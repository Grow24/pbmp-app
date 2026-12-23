FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnss3 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    && rm -rf /var/lib/apt/lists/*

COPY services/browser-use-mcp/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt uv \
    && browser-use install

COPY services/browser-use-mcp/guard.py services/browser-use-mcp/server.py .

ENV MCP_TRANSPORT=streamable-http
ENV PBMP_BROWSER_PORT=8010
ENV ANONYMIZED_TELEMETRY=false
ENV PYTHONUNBUFFERED=1

EXPOSE 8010

HEALTHCHECK --interval=20s --timeout=5s --start-period=40s --retries=12 \
    CMD curl -f http://localhost:8010/health || exit 1

CMD ["python", "server.py"]
