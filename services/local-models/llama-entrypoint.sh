#!/bin/sh
# llama.cpp starts only after Ollama has downloaded the model and the GGUF copy is complete.
set -eu

MODEL_PATH="${LLAMA_MODEL_PATH:-/models/model.gguf}"
READY="${MODEL_PATH}.ready"
ALIAS="${PBMP_LLAMA_ALIAS:-qwen2.5-0.5b}"

i=0
until [ -f "$READY" ] && [ -s "$MODEL_PATH" ]; do
  i=$((i + 1))
  if [ "$i" -ge 300 ]; then
    echo "GGUF model is not ready at ${MODEL_PATH}"
    exit 1
  fi
  sleep 2
done

# Workbench chat sends the canvas prompt, which is larger than the 2048 default.
exec /app/llama-server -m "$MODEL_PATH" --host 0.0.0.0 --port 8080 --ctx-size 16384 --threads 2 --alias "$ALIAS"
