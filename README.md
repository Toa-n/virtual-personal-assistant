# Virtual Personal Assistant

[![CI](https://github.com/Toa-n/virtual-personal-assistant/actions/workflows/test.yml/badge.svg)](https://github.com/Toa-n/virtual-personal-assistant/actions/workflows/test.yml)
[![Python](https://img.shields.io/badge/Python-3.10%2B-blue.svg)](https://www.python.org/)
[![Node.js](https://img.shields.io/badge/Node.js-23-blue.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

A desktop assistant with an animated Live2D avatar. You talk to it by text or voice, and it uses tools through the [Model Context Protocol (MCP)](https://modelcontextprotocol.io/): it can read and edit your Google Calendar, give directions, look up the university canteen menu and gym occupancy, and search research papers. It works with any OpenAI-compatible model server (a local Ollama or a hosted API), including small local models that have no native function calling.

> Built by a team of four students in the *Building LLM Applications* lab at RWTH Aachen University (summer semester 2025) and republished here with a fresh history. I led the backend; see [My role](#my-role) and [Team](#team) for who built what.

<!-- Add a short demo GIF here, e.g. docs/demo.gif: ask "What's on my calendar tomorrow?" and show the tool call and the avatar's reaction. -->

## Architecture

![Architecture](docs/Lab%20architecture.png)

1. The **Electron frontend** sends the user's message (typed, or transcribed by Vosk over a WebSocket) to the **API gateway**.
2. The gateway's **VPA client** collects the tools of all configured **MCP servers** and describes them in the system prompt.
3. The **LLM** replies with either a tool call or a final answer. Tool calls are parsed (plain JSON, fenced JSON or Python call syntax), executed on the MCP server, and the result is fed back to the model, up to a configurable tool-call budget.
4. The final answer carries an emotion tag (`[EMOTION: happy]`), which the gateway strips and maps to a facial expression for the avatar.

| Service | Port | Responsibility |
| --- | --- | --- |
| `api-gateway` | 8000 | FastAPI: chat, model list, runtime configuration, speech recognition WebSocket |
| `google-mcp` (`time-and-direction`) | 8080 | Google Calendar (list, create, update, delete events), Google Maps directions, time zones |
| `rwth-mcp` | 8081 | RWTH canteen menus (by date, type or ingredient) and gym occupancy |
| `research-mcp` | 8082 | Paper search through the Semantic Scholar API |

## My role

I'm Toan Nguyen, the group coordinator and backend lead. I designed the microservice architecture and wrote:

- **[`vpa_client.py`](BackEnd/api-gateway/client/vpa_client.py)**: the agent loop. It connects to several MCP servers at once through `fastmcp`, builds the tool-aware system prompt, parses tool calls from free-form model output and enforces a tool-call budget. Tool calling is done by prompting rather than through a native function-calling API, so small local models (Gemma, Qwen) work too.
- **[`api_gateway.py`](BackEnd/api-gateway/api_gateway.py)**: the REST API for chat, model listing and switching the LLM endpoint, API key, MCP servers and tool budget at runtime. (The emotion parsing and the speech recognition WebSocket in this file are by F. K..)
- **[Google MCP server](BackEnd/MCPServer/time-and-direction/)**: Google Calendar event management with OAuth, Google Maps directions and time zone queries.
- **[Research MCP server](BackEnd/MCPServer/research/main.py)**: Semantic Scholar paper search.
- **Deployment**: Dockerfiles, [Docker Compose](compose.yaml), the [`run.py`](run.py) launcher, and bundling the Live2D + Electron app.

While preparing this repository I fixed bugs in my part and added tests ([commit history](../../commits/main)):

- Tool calls written as Python call syntax were never recognized, so they reached the user as text instead of running.
- The agent loop allowed one tool call more than its budget.
- The API key was readable by any web page through the configuration endpoint.
- LLM calls blocked the server's event loop.
- Folder-name casing broke Docker Compose on Linux.
- Secrets could be copied into Docker images.

## Quick start

### Prerequisites

- An LLM server: [Ollama](https://ollama.com/) with a model pulled (we used Qwen and Gemma models), or any OpenAI-compatible API.
- Docker with Docker Compose, **or** Python 3.10+ with [uv](https://docs.astral.sh/uv/).
- Node.js 23 for the Electron frontend.
- For the Google MCP server: a Google Cloud project with the Calendar API enabled, an OAuth client of type *Desktop app*, and a Maps Directions API key.

### 1. Configure the Google MCP server

The server signs in to Google when it starts, so it needs an OAuth token first. Create one by running it locally once:

```bash
cp BackEnd/MCPServer/time-and-direction/.env.example BackEnd/MCPServer/time-and-direction/.env   # add GOOGLE_MAPS_API_KEY
# save the downloaded OAuth client file as BackEnd/MCPServer/time-and-direction/secrets/credentials.json
cd BackEnd/MCPServer/time-and-direction
uv run main.py   # opens the Google consent screen, then writes secrets/token.json
```

For Docker, copy `credentials.json` and `token.json` into `google-config/`, then create the env files:

```bash
cp google-config/.env.example google-config/.env                         # GOOGLE_MAPS_API_KEY
cp semantic-scholar-config/.env.example semantic-scholar-config/.env     # optional API key
```

All of these files are git-ignored and excluded from the Docker images.

### 2. Start the backend

**With Docker Compose**

```bash
docker compose up --build
```

By default, the gateway uses Ollama on the host (`http://host.docker.internal:11434`). To use another server, run `NGROK_BASE_URL=https://your-llm-server docker compose up`. On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` so the containers can reach it.

**Or locally**

```bash
uv run run.py http://localhost:11434
```

This opens one terminal for each backend service and one for the Electron app.

### 3. Start the frontend

```bash
cd FrontEnd/Electron
npm install
npm start
```

Pick a model in the app. The settings panel changes the LLM URL, API key, MCP servers and tool-call limit at runtime. To use a hosted model, enter its OpenAI-compatible base URL and API key there.

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/generate` | `{"model", "prompt"}` → `{"response", "model", "tools_called", "gesture"}` |
| `GET` | `/api/listmodels` | Models offered by the LLM server |
| `GET` | `/api/get_config` | Current LLM URL, MCP servers and tool-call limit; the API key is masked |
| `POST` | `/api/set_config` | Change the LLM URL, API key, MCP servers or tool-call limit without a restart |
| `GET` | `/api/clearhistory` | Reset the conversation |
| `GET` | `/api/languages` | Speech recognition languages (English, German) |
| `WS` | `/ws?language=en-us` | Streaming speech recognition: 16 kHz PCM audio in, partial and final transcripts out |
| `GET` | `/api/health` | Health check |

## Tests

Each service is its own uv project, so its tests run in its own environment, as in [CI](.github/workflows/test.yml):

```bash
uv run --project BackEnd/api-gateway --with pytest --with pytest-asyncio python -m pytest tests/test_api_gateway.py tests/test_vpa_client.py
uv run --project BackEnd/MCPServer/RWTH --with pytest --with pytest-asyncio python -m pytest tests/test_MCPServer_RWTH.py
cd FrontEnd/Electron && npm run unit-test
```

The agent loop is tested against a fake LLM and a fake MCP client: tool calls in every supported format, the tool-call budget, and the masking of the API key.

## Project structure

```text
BackEnd/
  api-gateway/             FastAPI gateway; client/vpa_client.py is the agent loop
  MCPServer/
    time-and-direction/    Google Calendar, Maps directions, time zones
    RWTH/                  canteen menus and gym occupancy
    research/              Semantic Scholar search
FrontEnd/Electron/         Electron app: chat window, settings, TTS, Live2D avatar
tests/                     backend tests
google-config/             secrets for the Google MCP server in Docker (git-ignored)
semantic-scholar-config/   API key for the research MCP server in Docker (git-ignored)
compose.yaml               runs the four backend services
run.py                     starts everything locally without Docker
```

## Limitations

- The app was built as a single-user desktop app: the gateway keeps one shared conversation and configuration, has no authentication, and allows requests from any origin. It is not meant to be exposed to a network.
- The Google MCP server needs valid OAuth credentials before it starts.

## Team

* **Toan Nguyen**
  * **Group Coordinator & Backend Development Lead**
  * Designed the project's microservice architecture and decoupled the code base to fit this architecture.
  * Developed the backend components
    * API gateway
    * MCP client, LLM client, and the agentic workflow for tool calls
    * Prompt engineering and text processing to support the agentic workflow
    * Backbone design and implementation of the MCP server tools logic
  * Set up build & deployment: dockerized the backend, bundled the Live2D + Electron app
  * Midterm and final presentation and demo
* **F. K.**
  * **Frontend Development Lead**
  * Designed and implemented the frontend interface and core functionality.
  * Integrated interactive Live2D characters and enhanced user interaction.
    * Implementation of emotion changes and their integration into the agentic workflow
  * Developed ASR (automatic speech recognition) and TTS (text-to-speech) features.
  * Integrated all frontend features into a consistent visual experience.
  * Midterm and final presentation
* **D. Z.**
  * **LLM Deployment & Integration**
  * Deployed large language models (LLMs) on remote servers and implemented communication between the server and the local application.
  * Contributed to the application's connection logic and ensured robust end-to-end communication.
  * Implemented the RWTH MCP server: canteen menu queries by date, type or ingredient, and gym occupancy.
  * Backend unit tests and GitLab CI/CD pipeline
  * Midterm and final presentation
  * Main author of the repo READMEs and the technical report
* **Y. P.**
  * Initial Electron project setup and Live2D sample integration
  * CI/CD workflow and unit tests

## License and acknowledgements

The project is licensed under the [Apache License 2.0](LICENSE).

The avatar uses the [Live2D Cubism SDK for Web](https://www.live2d.com/en/sdk/about/) and Live2D's official sample models, © Live2D Inc., under Live2D's own license terms (see [`Framework/LICENSE.md`](FrontEnd/Electron/Live2D/Framework/LICENSE.md) and [`public/Core/LICENSE.md`](FrontEnd/Electron/Live2D/public/Core/LICENSE.md)). Speech recognition uses [Vosk](https://alphacephei.com/vosk/); the backend is built on [FastAPI](https://fastapi.tiangolo.com/) and [FastMCP](https://gofastmcp.com/).
