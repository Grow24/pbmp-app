/** Optional local OpenAI-compatible model, such as Ollama, llama.cpp, or vLLM. */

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

export function localModelConfig(env = process.env) {
  const url = (envFirst(env, ['PBMP_LOCAL_MODEL_URL']) || 'http://127.0.0.1:11434/v1').replace(/\/$/, '')
  return {
    url,
    model: envFirst(env, ['PBMP_LOCAL_MODEL']) || '',
    alias: 'pbmp-local',
  }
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

export async function inspectLocalModel(env = process.env, fetchImpl = fetch) {
  const config = localModelConfig(env)
  const href = modelsUrl(config.url)
  if (!href) return { ok: false, configured: false, error: 'Local model URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { ok: false, configured: true, url: config.url, alias: config.alias, error: `Local model returned ${upstream.status}` }
    }
    const rows = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : []
    const models = rows.map((item) => String(item.id || item.model || item.name || '')).filter(Boolean)
    return {
      ok: models.length > 0,
      configured: true,
      url: config.url,
      alias: config.alias,
      runtime: /11434/.test(config.url) ? 'openai-compatible' : 'openai-compatible',
      model: config.model || models[0] || '',
      models,
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { ok: false, configured: true, url: config.url, alias: config.alias, error: 'Local model timed out' }
    }
    return { ok: false, configured: true, url: config.url, alias: config.alias, error: 'Local model is not running' }
  } finally {
    clearTimeout(timer)
  }
}
