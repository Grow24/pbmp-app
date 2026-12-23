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
