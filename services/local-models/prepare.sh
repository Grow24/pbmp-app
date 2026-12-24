#!/bin/sh
# Ollama downloads the model. This script copies the GGUF blob so llama.cpp can run it.
set -eu

MODEL="${PBMP_OLLAMA_PULL:-qwen2.5:0.5b}"
OLLAMA_DIR="${OLLAMA_MODELS:-/root/.ollama}"
OUT="${LLAMA_MODEL_PATH:-/models/model.gguf}"
READY="${OUT}.ready"
TMP="${OUT}.partial"

echo "Waiting for Ollama to download ${MODEL}"
i=0
until ollama pull "$MODEL"; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then
    echo "Ollama could not download ${MODEL}"
    exit 1
  fi
  sleep 2
done

mkdir -p "$(dirname "$OUT")"
found=""
from_path=$(ollama show --modelfile "$MODEL" | awk '/^FROM / { print $2; exit }')
if [ -n "$from_path" ] && [ -f "$from_path" ]; then
  magic=$(dd if="$from_path" bs=4 count=1 2>/dev/null || true)
  if [ "$magic" = "GGUF" ]; then
    found="$from_path"
  fi
fi

if [ -z "$found" ]; then
  for blob in "$OLLAMA_DIR"/models/blobs/sha256-*; do
    [ -f "$blob" ] || continue
    magic=$(dd if="$blob" bs=4 count=1 2>/dev/null || true)
    if [ "$magic" = "GGUF" ]; then
      found="$blob"
      break
    fi
  done
fi

if [ -z "$found" ]; then
  echo "Ollama downloaded ${MODEL}, but no GGUF blob was found"
  exit 1
fi

rm -f "$TMP" "$READY"
cp "$found" "$TMP"
mv "$TMP" "$OUT"
touch "$READY"
echo "Copied GGUF for llama.cpp to ${OUT}"

# Keep the prep container alive so Coolify does not treat a finished job as a crash.
while true; do
  sleep 3600
done
