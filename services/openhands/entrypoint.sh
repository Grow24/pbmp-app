#!/bin/sh
set -eu

mkdir -p /workspace/project
rm -rf /workspace/project/python_service /workspace/project/README.md
cp -a /opt/pbmp-sample/. /workspace/project/

exec /usr/local/bin/openhands-agent-server --host 0.0.0.0 --port "${PBMP_OPENHANDS_PORT:-8020}"
