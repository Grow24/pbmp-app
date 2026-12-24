FROM ghcr.io/openhands/agent-server:latest-python

USER root
WORKDIR /workspace

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && python -m pip install --no-cache-dir pytest

COPY services/openhands/sample-project /opt/pbmp-sample
COPY services/openhands/entrypoint.sh /opt/pbmp-openhands-entrypoint.sh
RUN chmod +x /opt/pbmp-openhands-entrypoint.sh \
    && mkdir -p /workspace/project /workspace/conversations \
    && chown -R openhands:openhands /workspace /opt/pbmp-sample /opt/pbmp-openhands-entrypoint.sh

USER openhands

ENV PBMP_OPENHANDS_PORT=8020
ENV PYTHONUNBUFFERED=1
ENV DO_NOT_TRACK=1
ENV OPENHANDS_SUPPRESS_BANNER=1

EXPOSE 8020

HEALTHCHECK --interval=20s --timeout=5s --start-period=40s --retries=12 \
    CMD curl -f http://localhost:8020/health || exit 1

ENTRYPOINT ["/opt/pbmp-openhands-entrypoint.sh"]
