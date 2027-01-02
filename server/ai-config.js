/** Chat can go through LiteLLM. Speech, images, and usage stay on the direct provider key. */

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

export function readMediaConfig(env = process.env, stored = {}) {
  const base = (envFirst(env, ['AI_BASE_URL', 'OPENAI_BASE_URL', 'LIBRECHAT_BASE_URL']) || stored.base || 'https://api.openai.com/v1').replace(/\/$/, '')
  const key = envFirst(env, ['AI_API_KEY', 'OPENAI_API_KEY', 'LIBRECHAT_API_KEY']) || stored.key || ''
  return {
    base,
    key,
    model: envFirst(env, ['AI_MODEL', 'OPENAI_MODEL']) || stored.model || 'gpt-4o-mini',
    configured: Boolean(key),
    gateway: 'direct',
    ttsModel: envFirst(env, ['AI_TTS_MODEL']) || 'tts-1',
    ttsVoice: envFirst(env, ['AI_TTS_VOICE']) || 'alloy',
    transcribeModel: envFirst(env, ['AI_TRANSCRIBE_MODEL']) || 'whisper-1',
    imageModel: envFirst(env, ['AI_IMAGE_MODEL']) || 'gpt-image-2.6-flare',
  }
}

export function readChatConfig(env = process.env, stored = {}) {
  const media = readMediaConfig(env, stored)
  const litellmBase = envFirst(env, ['LITELLM_BASE_URL'])
  const litellmKey = envFirst(env, ['LITELLM_MASTER_KEY'])
  if (!litellmBase || !litellmKey) return media
  return {
    ...media,
    base: litellmBase.replace(/\/$/, ''),
    key: litellmKey,
    model: envFirst(env, ['AI_MODEL', 'OPENAI_MODEL']) || stored.model || 'pbmp-communication',
    configured: true,
    gateway: 'litellm',
  }
}

export function litellmHealthUrl(base) {
  const trimmed = String(base || '').trim().replace(/\/$/, '')
  if (!trimmed) return ''
  return `${trimmed.replace(/\/v1$/, '')}/health/liveliness`
}

let resolvedCache = { at: 0, config: null }

export async function resolveChatConfig(env = process.env, stored = {}, fetchImpl = fetch) {
  const primary = readChatConfig(env, stored)
  if (primary.gateway !== 'litellm') return primary
  const cacheable = fetchImpl === fetch
  if (cacheable && resolvedCache.config && Date.now() - resolvedCache.at < 5000) return resolvedCache.config
  const health = await inspectLiteLLM(env, fetchImpl)
  let next = primary
  if (!health.ok) {
    const media = readMediaConfig(env, stored)
    if (media.key) {
      next = {
        ...media,
        gateway: 'direct',
        model: media.model || 'gpt-4o-mini',
      }
    }
  }
  if (cacheable) resolvedCache = { at: Date.now(), config: next }
  return next
}

export async function inspectLiteLLM(env = process.env, fetchImpl = fetch) {
  const config = readChatConfig(env)
  if (config.gateway !== 'litellm') {
    return { ok: false, configured: false, error: 'LiteLLM is not configured' }
  }
  const href = litellmHealthUrl(config.base)
  if (!href) return { ok: false, configured: true, error: 'LiteLLM URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2500)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const text = await upstream.text().catch(() => '')
    if (!upstream.ok) {
      return { ok: false, configured: true, url: href, error: `LiteLLM health returned ${upstream.status}` }
    }
    return { ok: true, configured: true, url: href, status: text.replace(/"/g, '').slice(0, 80) || 'alive' }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { ok: false, configured: true, url: href, error: 'LiteLLM timed out' }
    }
    const cause = error?.cause?.code || error?.code || error?.message || 'LiteLLM is not reachable'
    return { ok: false, configured: true, url: href, error: String(cause).slice(0, 120) }
  } finally {
    clearTimeout(timer)
  }
}
