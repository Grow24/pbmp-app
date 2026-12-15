/**
 * Speech-to-text and text-to-speech for WhatsApp. Uses the configured OpenAI-compatible key.
 * Live WhatsApp voice/video calling is outside the Cloud API message webhook used here —
 * phrases like "whatsapp call" get an unavailable reply instead of placing a call.
 */

function cleanPhrase(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function wantsVoiceReply(text) {
  return [
    'voice reply',
    'send voice',
    'reply with voice',
    'voice note',
    'send voice note',
    'sample voice',
  ].includes(cleanPhrase(text))
}

export function wantsCalling(text) {
  return [
    'call me',
    'whatsapp call',
    'voice call',
    'video call',
    'start a call',
    'phone call',
  ].includes(cleanPhrase(text))
}

export function wantsVideoReply(text) {
  return [
    'video reply',
    'send video',
    'reply with video',
    'sample video',
  ].includes(cleanPhrase(text))
}

export function callingUnavailableReply() {
  return 'PBMP WhatsApp does not place a live voice or video call on this number. Send text, a voice note, or choose a stored question.'
}

export function videoReplyUnavailableReply() {
  return 'PBMP does not generate a WhatsApp video reply. Send a voice note for speech, or open the dashboard for the workbench page.'
}

export function sampleVoiceScript() {
  return 'This is a PBMP sample voice note. It is not a live call and not a stored business figure.'
}

export async function transcribeAudio(bytes, mime, config, fetchImpl = fetch) {
  if (!config?.configured || !config.key) {
    return { ok: false, text: '', error: 'speech_not_configured' }
  }
  if (!bytes?.length) return { ok: false, text: '', error: 'empty_audio' }
  const form = new FormData()
  const type = String(mime || 'audio/ogg').split(';')[0].trim() || 'audio/ogg'
  const filename = type.includes('mpeg') || type.includes('mp3')
    ? 'note.mp3'
    : type.includes('mp4') || type.includes('m4a')
      ? 'note.m4a'
      : type.includes('wav')
        ? 'note.wav'
        : type.includes('webm')
          ? 'note.webm'
          : type.includes('mp4') || type.includes('video')
            ? 'note.mp4'
            : 'note.ogg'
  form.set('file', new Blob([bytes], { type }), filename)
  form.set('model', String(config.transcribeModel || 'whisper-1'))
  form.set('response_format', 'json')
  const response = await fetchImpl(`${config.base}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.key}` },
    body: form,
    signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) {
    const detail = await response.text()
    return { ok: false, text: '', error: detail.slice(0, 300) || `transcribe_failed_${response.status}` }
  }
  const json = await response.json().catch(() => ({}))
  const text = String(json.text || '').replace(/\s+/g, ' ').trim()
  if (!text) return { ok: false, text: '', error: 'empty_transcript' }
  return { ok: true, text: text.slice(0, 4000), error: null }
}

export async function synthesizeVoice(text, config, fetchImpl = fetch) {
  if (!config?.configured || !config.key) {
    return { ok: false, bytes: null, mime: '', error: 'speech_not_configured' }
  }
  const input = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900)
  if (!input) return { ok: false, bytes: null, mime: '', error: 'empty_text' }
  const response = await fetchImpl(`${config.base}/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: String(config.ttsModel || 'tts-1'),
      voice: String(config.ttsVoice || 'alloy'),
      input,
      response_format: 'opus',
    }),
    signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) {
    const detail = await response.text()
    return { ok: false, bytes: null, mime: '', error: detail.slice(0, 300) || `tts_failed_${response.status}` }
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length) return { ok: false, bytes: null, mime: '', error: 'empty_tts' }
  return { ok: true, bytes, mime: 'audio/ogg', error: null }
}
