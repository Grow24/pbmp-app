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
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const TRANSCRIPT_LIMIT = 16000
const CHUNK_SECONDS = 45
const FFMPEG_TIMEOUT_MS = 60000
const VOICE_TEXT_LIMIT = 16000
// OpenAI speech accepts up to 4096 characters. A WhatsApp voice-note transcript
// fits in one request. WhatsApp shows the voice play icon only when the file is 512 KB or smaller.
const VOICE_CHUNK_CHARS = 4000
const WHATSAPP_VOICE_MAX_BYTES = 512 * 1024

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

function readWavLayout(bytes) {
  if (!bytes || bytes.length < 12) return null
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return null
  let offset = 12
  let fmt = null
  let dataOffset = -1
  let dataSize = 0
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + size > bytes.length) break
    if (id === 'fmt ') fmt = bytes.subarray(start, start + size)
    if (id === 'data') {
      dataOffset = start
      dataSize = size
      break
    }
    offset = start + size + (size % 2)
  }
  if (!fmt || fmt.length < 16 || dataOffset < 0) return null
  const byteRate = fmt.readUInt32LE(8)
  const blockAlign = fmt.readUInt16LE(12) || 1
  if (!byteRate) return null
  return { fmt, dataOffset, dataSize, byteRate, blockAlign, duration: dataSize / byteRate }
}

function wavDurationSeconds(bytes) {
  const layout = readWavLayout(bytes)
  if (layout) return layout.duration
  if (!bytes || bytes.length < 44) return 0
  const byteRate = bytes.readUInt32LE(28)
  if (!byteRate) return 0
  return Math.max(0, (bytes.length - 44) / byteRate)
}

function wrapWav(fmt, pcm) {
  const fmtSize = fmt.length
  const dataSize = pcm.length
  const header = Buffer.alloc(12 + 8 + fmtSize + 8)
  header.write('RIFF', 0)
  header.writeUInt32LE(header.length - 8 + dataSize, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(fmtSize, 16)
  fmt.copy(header, 20)
  const dataHeaderAt = 20 + fmtSize
  header.write('data', dataHeaderAt)
  header.writeUInt32LE(dataSize, dataHeaderAt + 4)
  return Buffer.concat([header, pcm])
}

/** Split a PCM WAV into pieces no longer than chunkSeconds. */
export function splitWavChunks(bytes, chunkSeconds = CHUNK_SECONDS) {
  const layout = readWavLayout(bytes)
  if (!layout) return []
  const pcm = bytes.subarray(layout.dataOffset, layout.dataOffset + layout.dataSize)
  if (layout.duration <= chunkSeconds) {
    return [{ bytes, mime: 'audio/wav', filename: 'note.wav' }]
  }
  const chunkBytes = Math.max(layout.blockAlign, Math.floor(chunkSeconds * layout.byteRate / layout.blockAlign) * layout.blockAlign)
  const chunks = []
  for (let start = 0, index = 0; start < pcm.length; start += chunkBytes, index += 1) {
    const piece = pcm.subarray(start, Math.min(pcm.length, start + chunkBytes))
    if (!piece.length) continue
    chunks.push({
      bytes: wrapWav(layout.fmt, piece),
      mime: 'audio/wav',
      filename: `chunk_${String(index).padStart(3, '0')}.wav`,
    })
  }
  return chunks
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
    return []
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
      console.error('WhatsApp audio conversion failed', converted.stderr || '')
      return []
    }

    const wav = await readFile(wavPath)
    const duration = wavDurationSeconds(wav)
    // Split in process. A single long file can stop near 60s on the speech gateway.
    const chunks = splitWavChunks(wav, CHUNK_SECONDS)
    if (chunks.length > 1) {
      console.info(`WhatsApp audio split into ${chunks.length} chunks`, { duration: Number(duration.toFixed(2)) })
      return chunks
    }
    if (chunks.length === 1 && duration && duration <= CHUNK_SECONDS) return chunks
    console.error('WhatsApp audio split failed; refusing to send one long note', { duration, bytes: wav.length })
    return []
  } catch (error) {
    console.error('WhatsApp audio prep failed', error?.message || error)
    return []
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
  if (!chunks.length) return { ok: false, text: '', error: 'audio_split_failed' }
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

function cleanSpeechText(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Keep each spoken piece short enough for one speech request. */
export function splitSpeechText(text, limit = VOICE_CHUNK_CHARS) {
  const value = cleanSpeechText(text)
  if (!value) return []
  if (value.length <= limit) return [value]
  const parts = []
  let rest = value
  while (rest.length > limit) {
    let cut = rest.lastIndexOf(' ', limit)
    if (cut < Math.floor(limit * 0.6)) cut = limit
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) parts.push(rest)
  return parts.filter(Boolean)
}

async function speakChunk(input, config, fetchImpl, responseFormat) {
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
      response_format: responseFormat,
    }),
    signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) {
    const detail = await response.text()
    return { ok: false, bytes: null, mime: '', error: detail.slice(0, 300) || `tts_failed_${response.status}` }
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length) return { ok: false, bytes: null, mime: '', error: 'empty_tts' }
  return {
    ok: true,
    bytes,
    mime: responseFormat === 'wav' ? 'audio/wav' : 'audio/ogg',
    error: null,
  }
}

export async function synthesizeVoice(text, config, fetchImpl = fetch, deps = {}) {
  if (!config?.configured || !config.key) {
    return { ok: false, bytes: null, mime: '', error: 'speech_not_configured' }
  }
  const input = cleanSpeechText(text).slice(0, VOICE_TEXT_LIMIT)
  const parts = splitSpeechText(input)
  if (!parts.length) return { ok: false, bytes: null, mime: '', error: 'empty_text' }
  if (parts.length === 1) return speakChunk(parts[0], config, fetchImpl, 'opus')

  const clips = []
  for (const part of parts) {
    let spoken = await speakChunk(part, config, fetchImpl, 'opus')
    if (!spoken.ok) spoken = await speakChunk(part, config, fetchImpl, 'opus')
    if (!spoken.ok) return spoken
    clips.push(spoken.bytes)
  }
  const join = deps.joinOpusClips || joinOpusClips
  const joined = await join(clips, deps)
  if (joined?.ok) return joined
  return { ok: false, bytes: null, mime: '', error: joined?.error || 'voice_join_failed', clips }
}

/** Re-encode speech to mono Opus small enough for a WhatsApp voice note. */
export async function prepareWhatsAppVoice(bytes, deps = {}) {
  if (!bytes?.length) return { ok: false, bytes: null, mime: '', error: 'empty_tts' }
  const exists = deps.commandExists || commandExists
  const run = deps.runCommand || runCommand
  if (!(await exists('ffmpeg'))) {
    return { ok: true, bytes, mime: 'audio/ogg', error: null, converted: false }
  }
  const dir = await mkdtemp(path.join(tmpdir(), 'pbmp-voice-'))
  try {
    const inputPath = path.join(dir, 'speech.ogg')
    const outPath = path.join(dir, 'reply.ogg')
    await writeFile(inputPath, bytes)
    const converted = await run('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '48000',
      '-c:a',
      'libopus',
      '-b:a',
      '24k',
      '-application',
      'voip',
      outPath,
    ], 120000)
    if (!converted.ok) {
      console.error('WhatsApp voice convert failed', converted.stderr || '')
      return { ok: true, bytes, mime: 'audio/ogg', error: null, converted: false }
    }
    const out = await readFile(outPath)
    if (!out.length) return { ok: true, bytes, mime: 'audio/ogg', error: null, converted: false }
    if (out.length > WHATSAPP_VOICE_MAX_BYTES) {
      console.error('WhatsApp voice file is still larger than 512 KB', { bytes: out.length })
    }
    return { ok: true, bytes: out, mime: 'audio/ogg', error: null, converted: true }
  } catch (error) {
    console.error('WhatsApp voice convert failed', error?.message || error)
    return { ok: true, bytes, mime: 'audio/ogg', error: null, converted: false }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

async function joinOpusClips(clips, deps = {}) {
  const exists = deps.commandExists || commandExists
  const run = deps.runCommand || runCommand
  if (!(await exists('ffmpeg'))) {
    return { ok: false, bytes: null, mime: '', error: 'ffmpeg_missing' }
  }
  const dir = await mkdtemp(path.join(tmpdir(), 'pbmp-voice-'))
  try {
    const lines = []
    for (let index = 0; index < clips.length; index += 1) {
      const filePath = path.join(dir, `part_${String(index).padStart(3, '0')}.ogg`)
      await writeFile(filePath, clips[index])
      lines.push(`file '${filePath.replace(/'/g, "'\\''")}'`)
    }
    const listPath = path.join(dir, 'list.txt')
    const outPath = path.join(dir, 'reply.ogg')
    await writeFile(listPath, `${lines.join('\n')}\n`)
    const joined = await run('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c:a',
      'libopus',
      '-b:a',
      '32k',
      '-ar',
      '48000',
      '-ac',
      '1',
      outPath,
    ], 120000)
    if (!joined.ok) {
      console.error('WhatsApp voice join failed', joined.stderr || '')
      return { ok: false, bytes: null, mime: '', error: 'voice_join_failed' }
    }
    const bytes = await readFile(outPath)
    if (!bytes.length) return { ok: false, bytes: null, mime: '', error: 'empty_tts' }
    return { ok: true, bytes, mime: 'audio/ogg', error: null }
  } catch (error) {
    console.error('WhatsApp voice join failed', error?.message || error)
    return { ok: false, bytes: null, mime: '', error: 'voice_join_failed' }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
