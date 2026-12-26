#!/bin/sh
# vLLM serves the virtual LLM. CPU needs bfloat16 and eager mode so compile warmup does not exhaust RAM.
set -eu

MODEL="${PBMP_VLLM_HF_MODEL:-Qwen/Qwen2.5-0.5B-Instruct}"
SERVED="${PBMP_VLLM_SERVED_NAME:-qwen2.5-0.5b-vllm}"
MAX_LEN="${PBMP_VLLM_MAX_MODEL_LEN:-2048}"
DTYPE="${PBMP_VLLM_DTYPE:-bfloat16}"

exec vllm serve "$MODEL" \
  --served-model-name "$SERVED" \
  --host 0.0.0.0 \
  --port 8000 \
  --dtype "$DTYPE" \
  --max-model-len "$MAX_LEN" \
  --enforce-eager
