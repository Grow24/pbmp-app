/**
 * Speech-to-text and text-to-speech for WhatsApp. Uses the configured OpenAI-compatible key.
 * Live WhatsApp voice/video calling is outside the Cloud API message webhook used here —
 * phrases like "whatsapp call" get an unavailable reply instead of placing a call.
 *
 * WhatsApp voice notes arrive as OGG/Opus. Some OpenAI-compatible gateways stop
 * transcribing around 60 seconds, so PBMP converts the note and reads it in
 * shorter chunks before joining the text.
 */

import { spawn } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const TRANSCRIPT_LIMIT = 16000
const CHUNK_SECONDS = 45
const FFMPEG_TIMEOUT_MS = 60000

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

export function audioFilename(mime) {
  const type = String(mime || 'audio/ogg').split(';')[0].trim() || 'audio/ogg'
  if (type.includes('mpeg') || type.includes('mp3')) return 'note.mp3'
  if (type.includes('wav')) return 'note.wav'
  if (type.includes('webm')) return 'note.webm'
  if (type.includes('mp4') || type.includes('m4a') || type.includes('video')) return 'note.m4a'
  return 'note.ogg'
}

function runCommand(command, args, timeoutMs = FFMPEG_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, timeoutMs)
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
      if (stderr.length > 2000) stderr = stderr.slice(-2000)
    })
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ ok: false, stdout: '', stderr: 'spawn_failed' })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ ok: code === 0, stdout: '', stderr })
    })
    child.stdout.on('data', () => {})
  })
}

async function commandExists(command) {
  const result = await runCommand(command, ['-version'], 5000)
  return result.ok
}

export async function ffmpegReady() {
  return commandExists('ffmpeg')
}

function wavDurationSeconds(bytes) {
  if (!bytes || bytes.length < 44) return 0
  const byteRate = bytes.readUInt32LE(28)
  if (!byteRate) return 0
  return Math.max(0, (bytes.length - 44) / byteRate)
}

/**
 * Convert a WhatsApp voice note to 16 kHz mono WAV and split it into
 * chunks short enough for a ~60s transcription gateway.
 * Falls back to the original bytes when ffmpeg is missing or conversion fails.
 */
export async function prepareAudioChunks(bytes, mime, deps = {}) {
  const original = {
    bytes,
    mime: String(mime || 'audio/ogg').split(';')[0].trim() || 'audio/ogg',
    filename: audioFilename(mime),
  }
  if (!bytes?.length) return [original]

  const exists = deps.commandExists || commandExists
  const run = deps.runCommand || runCommand
  const hasFfmpeg = await exists('ffmpeg')
  if (!hasFfmpeg) {
    console.error('WhatsApp audio chunking skipped because ffmpeg is not installed')
    return [original]
  }

  const dir = await mkdtemp(path.join(tmpdir(), 'pbmp-audio-'))
  try {
    const inputPath = path.join(dir, original.filename)
    const wavPath = path.join(dir, 'note.wav')
    await writeFile(inputPath, bytes)
    const converted = await run('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-ar',
      '16000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wavPath,
    ])
    if (!converted.ok) {
      console.error('WhatsApp audio conversion failed; sending the original note', converted.stderr || '')
      return [original]
    }

    const wav = await readFile(wavPath)
    const duration = wavDurationSeconds(wav)
    // Always split after conversion. A missing duration probe used to send a
    // 2-minute note as one file, and some gateways then stopped near 60s.
    if (duration && duration <= CHUNK_SECONDS) {
      return [{ bytes: wav, mime: 'audio/wav', filename: 'note.wav' }]
    }

    const pattern = path.join(dir, 'chunk_%03d.wav')
    const split = await run('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      wavPath,
      '-f',
      'segment',
      '-segment_time',
      String(CHUNK_SECONDS),
      '-reset_timestamps',
      '1',
      '-c',
      'copy',
      pattern,
    ])
    if (!split.ok) {
      console.error('WhatsApp audio split failed; sending the converted note as one file', split.stderr || '')
      return [{ bytes: wav, mime: 'audio/wav', filename: 'note.wav' }]
    }

    const names = (await readdir(dir))
      .filter((name) => /^chunk_\d+\.wav$/.test(name))
      .sort()
    const chunks = []
    for (const name of names) {
      const part = await readFile(path.join(dir, name))
      if (part.length) chunks.push({ bytes: part, mime: 'audio/wav', filename: name })
    }
    return chunks.length ? chunks : [original]
  } catch (error) {
    console.error('WhatsApp audio prep failed; sending the original note', error?.message || error)
    return [original]
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

async function transcribeChunk(chunk, config, fetchImpl) {
  const form = new FormData()
  const type = String(chunk.mime || 'audio/ogg').split(';')[0].trim() || 'audio/ogg'
  form.set('file', new Blob([chunk.bytes], { type }), chunk.filename || audioFilename(type))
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
  return { ok: true, text, error: null }
}

export async function transcribeAudio(bytes, mime, config, fetchImpl = fetch, prepareImpl = prepareAudioChunks) {
  if (!config?.configured || !config.key) {
    return { ok: false, text: '', error: 'speech_not_configured' }
  }
  if (!bytes?.length) return { ok: false, text: '', error: 'empty_audio' }

  const chunks = await prepareImpl(bytes, mime)
  const parts = []
  for (const chunk of chunks) {
    let heard = await transcribeChunk(chunk, config, fetchImpl)
    if (!heard.ok) heard = await transcribeChunk(chunk, config, fetchImpl)
    if (!heard.ok) return heard
    parts.push(heard.text)
  }
  const text = parts.join(' ').replace(/\s+/g, ' ').trim()
  if (!text) return { ok: false, text: '', error: 'empty_transcript' }
  return { ok: true, text: text.slice(0, TRANSCRIPT_LIMIT), error: null }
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
