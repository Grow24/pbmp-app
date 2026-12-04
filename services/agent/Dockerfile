FROM python:3.12-slim-bookworm
WORKDIR /srv
COPY services/agent /srv
RUN pip install --no-cache-dir .
EXPOSE 8091
CMD ["pbmp-agent-api"]
