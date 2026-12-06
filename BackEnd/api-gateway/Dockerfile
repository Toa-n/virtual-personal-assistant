FROM python:3.12-slim-trixie
COPY --from=ghcr.io/astral-sh/uv:0.8.11 /uv /uvx /bin/

ADD . /app

WORKDIR /app
RUN uv sync --locked

ENV MCP_SERVER_HOST=host.docker.internal
EXPOSE 8000

CMD ["uv", "run", "api_gateway.py"]
