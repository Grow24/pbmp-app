FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    curl git \
    && rm -rf /var/lib/apt/lists/*

COPY services/gptr-mcp/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY services/gptr-mcp/ .

ENV MCP_TRANSPORT=streamable-http
ENV DOCKER_CONTAINER=true
ENV RETRIEVER=duckduckgo
ENV PYTHONUNBUFFERED=1
ENV FAST_LLM=openai:gpt-4o-mini
ENV SMART_LLM=openai:gpt-4o-mini
ENV STRATEGIC_LLM=openai:gpt-4o-mini
ENV EMBEDDING=openai:text-embedding-3-small
ENV MAX_ITERATIONS=2

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

CMD ["python", "server.py"]
