# API Gateway

## Description

This API Gateway is a FastAPI-based microservice that routes requests between the frontend, MCP servers, and LLMs (local/remote). It supports model listing, status monitoring, speech I/O, and MCP tool calling for virtual assistant features.

## Features

- FastAPI REST endpoints for LLM and MCP integration.
- WebSocket endpoint for real-time ASR (speech recognition) using Vosk.
- Dynamic model listing and switching.
- Tool invocation via MCP servers (e.g., time, calendar, RWTH Mensa/Gym).
- Global chat history management.
- Health check endpoint.

## Endpoints

- `GET /health` or `/api/health`: Health check.
- `POST /api/generate`: Generate response using LLM and MCP tools.
- `GET /api/listmodels`: List available LLM models.
- `GET /api/clearhistory`: Clear chat history.
- `GET /api/languages`: List available ASR languages.
- `WS /ws`: WebSocket for speech-to-text.

## Usage

Start the API Gateway using the main function:

The service will run on `http://localhost:8000`.

## Environment & Configuration

Managed by `pyproject.toml` and `uv.lock`.
No need for manual `.env` configuration.

### Main files

- `api_gateway.py`: FastAPI application defining REST and WebSocket endpoints, request/response models, and integration logic for LLM and MCP servers.
- `mcp_client.py`: Implements MCP server connection, tool aggregation, tool invocation, and the logic for generating responses using LLMs and MCP tools.
- `requirements.txt`: Lists Python dependencies for the API Gateway.
- `pyproject.toml` / `uv.lock`: Manage project environment and dependency versions.
- `.python-version`: Specifies the Python version used for the project.

## Acknowledgments

This API Gateway leverages the following technologies and resources:

- **Python** and **FastAPI** for building scalable web APIs.
- **uv** for modern Python environment and dependency management.
- **Vosk** for real-time speech recognition.
- **OpenAI** and **Ollama** for LLM integration.
- **fastmcp** and **mcp[cli]** for MCP tool orchestration.
- **Starlette** for ASGI support.
