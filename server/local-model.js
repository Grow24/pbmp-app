/** Ollama downloads the local model. llama.cpp runs the GGUF. vLLM serves the virtual LLM alias. */

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

function cleanUrl(value, fallback) {
  return (value || fallback).replace(/\/$/, '')
}

export function localModelConfig(env = process.env) {
  const llamaUrl = cleanUrl(
    envFirst(env, ['PBMP_LLAMA_URL', 'PBMP_LOCAL_MODEL_URL']),
    'http://127.0.0.1:11436/v1',
  )
  const ollamaUrl = cleanUrl(envFirst(env, ['PBMP_OLLAMA_URL']), 'http://127.0.0.1:11435/v1')
  const vllmUrl = cleanUrl(envFirst(env, ['PBMP_VLLM_URL']), 'http://127.0.0.1:11437/v1')
  return {
    url: llamaUrl,
    model: envFirst(env, ['PBMP_LOCAL_MODEL']) || 'openai/qwen2.5-0.5b',
    alias: 'pbmp-local',
    llama: {
      url: llamaUrl,
      model: envFirst(env, ['PBMP_LOCAL_MODEL']) || 'openai/qwen2.5-0.5b',
      alias: 'pbmp-local',
      runtime: 'llama.cpp',
    },
    ollama: {
      url: ollamaUrl,
      model: envFirst(env, ['PBMP_OLLAMA_MODEL']) || 'openai/qwen2.5:0.5b',
      alias: 'pbmp-ollama',
      runtime: 'ollama',
    },
    vllm: {
      url: vllmUrl,
      model: envFirst(env, ['PBMP_VLLM_MODEL']) || 'openai/qwen2.5-0.5b-vllm',
      alias: 'pbmp-vllm',
      runtime: 'vllm',
    },
  }
}

export function localRuntimeForSituation(situation, local) {
  if (situation === 'ollama') return { runtime: local?.ollama, label: 'Ollama' }
  if (situation === 'vllm') return { runtime: local?.vllm, label: 'vLLM' }
  if (situation === 'local') return { runtime: local?.llama, label: 'llama.cpp' }
  return { runtime: null, label: '' }
}

export function isPrivateRuntime(situation) {
  return situation === 'local' || situation === 'ollama' || situation === 'vllm'
}

function modelsUrl(base) {
  try {
    const parsed = new URL(base)
    parsed.pathname = `${parsed.pathname.replace(/\/$/, '')}/models`.replace(/\/{2,}/g, '/')
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

async function inspectRuntime(runtime, fetchImpl) {
  const href = modelsUrl(runtime.url)
  if (!href) return { ok: false, configured: false, ...runtime, error: 'Local model URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { ok: false, configured: true, ...runtime, error: `${runtime.runtime} returned ${upstream.status}` }
    }
    const rows = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : []
    const models = rows.map((item) => String(item.id || item.model || item.name || '')).filter(Boolean)
    return {
      ok: models.length > 0,
      configured: true,
      ...runtime,
      model: models[0] || runtime.model,
      models,
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { ok: false, configured: true, ...runtime, error: `${runtime.runtime} timed out` }
    }
    return { ok: false, configured: true, ...runtime, error: `${runtime.runtime} is not running` }
  } finally {
    clearTimeout(timer)
  }
}

export async function inspectLocalModel(env = process.env, fetchImpl = fetch) {
  const config = localModelConfig(env)
  const [llama, ollama, vllm] = await Promise.all([
    inspectRuntime(config.llama, fetchImpl),
    inspectRuntime(config.ollama, fetchImpl),
    inspectRuntime(config.vllm, fetchImpl),
  ])
  return {
    ok: Boolean(llama.ok),
    configured: true,
    url: llama.url,
    alias: llama.alias,
    runtime: llama.runtime,
    model: llama.model,
    models: llama.models || [],
    error: llama.ok ? undefined : llama.error,
    llama,
    ollama,
    vllm,
  }
}
