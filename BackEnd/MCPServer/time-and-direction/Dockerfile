FROM python:3.12-slim-trixie
COPY --from=ghcr.io/astral-sh/uv:0.8.11 /uv /uvx /bin/

ADD . /app

WORKDIR /app
RUN uv sync --locked

ENV ENV=production

EXPOSE 8080

CMD ["uv", "run", "main.py"]