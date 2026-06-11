FROM python:3.11-slim

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY pyproject.toml .
COPY src/ src/

RUN uv sync --no-dev

EXPOSE 8892

CMD ["/bin/sh", "-lc", "uv run osint-mcp --transport ${MCP_TRANSPORT:-http} --host ${MCP_HOST:-0.0.0.0} --port ${MCP_PORT:-8892}"]
