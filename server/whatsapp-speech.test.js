import assert from 'node:assert/strict'
import test from 'node:test'
import {
  callingUnavailableReply,
  prepareAudioChunks,
  prepareWhatsAppVoice,
  splitSpeechText,
  splitWavChunks,
  sampleVoiceScript,
  synthesizeVoice,
  transcribeAudio,
  videoReplyUnavailableReply,
  wantsCalling,
  wantsVideoReply,
  wantsVoiceReply,
  ffmpegReady,
} from './whatsapp-speech.js'

test('voice, video reply, and calling phrases stay exact', () => {
  assert.equal(wantsVoiceReply('voice reply'), true)
  assert.equal(wantsVoiceReply('sample voice'), true)
  assert.equal(wantsVoiceReply('list projects'), false)
  assert.equal(wantsVideoReply('send video'), true)
  assert.equal(wantsCalling('whatsapp call'), true)
  assert.match(callingUnavailableReply(), /does not place a live/i)
  assert.match(videoReplyUnavailableReply(), /does not generate a WhatsApp video reply/i)
})

test('transcription and voice synthesis use the configured speech endpoints', async () => {
  const config = { configured: true, key: 'secret-key', base: 'https://api.example.test/v1', ttsModel: 'tts-1', ttsVoice: 'alloy', transcribeModel: 'whisper-1' }
  const fakeFetch = async (url, options = {}) => {
    if (String(url).endsWith('/audio/transcriptions')) {
      assert.equal(options.headers.Authorization, 'Bearer secret-key')
      return { ok: true, json: async () => ({ text: 'list projects' }) }
    }
    if (String(url).endsWith('/audio/speech')) {
      const body = JSON.parse(options.body)
      assert.equal(body.response_format, 'opus')
      assert.equal(body.input.includes(sampleVoiceScript().slice(0, 20)), true)
      return { ok: true, arrayBuffer: async () => Uint8Array.from([9, 8, 7]).buffer }
    }
    throw new Error(`unexpected url ${url}`)
  }
  const keepOriginal = async (bytes, mime) => [{ bytes, mime, filename: 'note.ogg' }]
  const heard = await transcribeAudio(Buffer.from([1]), 'audio/ogg', config, fakeFetch, keepOriginal)
  assert.equal(heard.ok, true)
  assert.equal(heard.text, 'list projects')
  const spoken = await synthesizeVoice(sampleVoiceScript(), config, fakeFetch)
  assert.equal(spoken.ok, true)
  assert.equal(spoken.mime, 'audio/ogg')
  assert.deepEqual([...spoken.bytes], [9, 8, 7])
  assert.equal(JSON.stringify(heard).includes('secret-key'), false)
  assert.equal(JSON.stringify(spoken).includes('secret-key'), false)
})

test('a voice-note transcript longer than 900 characters is spoken in one Opus reply', async () => {
  const config = { configured: true, key: 'secret-key', base: 'https://api.example.test/v1', ttsModel: 'tts-1', ttsVoice: 'alloy' }
  const words = Array.from({ length: 180 }, (_, index) => `word${index + 1}`).join(' ')
  assert.ok(words.length > 900)
  assert.ok(words.length < 4000)
  assert.deepEqual(splitSpeechText(words), [words])
  const seen = []
  const fakeFetch = async (url, options = {}) => {
    assert.equal(String(url).endsWith('/audio/speech'), true)
    const body = JSON.parse(options.body)
    seen.push(body)
    assert.equal(body.response_format, 'opus')
    assert.equal(body.input, words)
    return { ok: true, arrayBuffer: async () => Uint8Array.from([4, 5, 6]).buffer }
  }
  const spoken = await synthesizeVoice(words, config, fakeFetch)
  assert.equal(spoken.ok, true)
  assert.equal(spoken.mime, 'audio/ogg')
  assert.deepEqual([...spoken.bytes], [4, 5, 6])
  assert.equal(seen.length, 1)
  assert.equal(JSON.stringify(spoken).includes('secret-key'), false)
})

test('a transcript longer than one speech request is spoken in every piece', async () => {
  const config = { configured: true, key: 'secret-key', base: 'https://api.example.test/v1', ttsModel: 'tts-1', ttsVoice: 'alloy' }
  const words = Array.from({ length: 900 }, (_, index) => `word${index + 1}`).join(' ')
  assert.ok(words.length > 4000)
  const pieces = splitSpeechText(words)
  assert.ok(pieces.length > 1)
  assert.equal(pieces.join(' '), words)
  const seen = []
  const fakeFetch = async (url, options = {}) => {
    assert.equal(String(url).endsWith('/audio/speech'), true)
    const body = JSON.parse(options.body)
    seen.push(body.input)
    assert.equal(body.response_format, 'opus')
    assert.ok(body.input.length <= 4000)
    return { ok: true, arrayBuffer: async () => Uint8Array.from([1, 2, seen.length]).buffer }
  }
  const spoken = await synthesizeVoice(words, config, fakeFetch, {
    joinOpusClips: async (clips) => {
      assert.equal(clips.length, pieces.length)
      return { ok: true, bytes: Buffer.from([7, 7, 7]), mime: 'audio/ogg', error: null }
    },
  })
  assert.equal(spoken.ok, true)
  assert.equal(spoken.mime, 'audio/ogg')
  assert.deepEqual([...spoken.bytes], [7, 7, 7])
  assert.equal(seen.length, pieces.length)
  assert.equal(seen.join(' '), words)
  assert.equal(JSON.stringify(spoken).includes('secret-key'), false)
})

test('a long voice note is transcribed in every chunk, not only the first minute', async () => {
  const config = { configured: true, key: 'secret-key', base: 'https://api.example.test/v1', transcribeModel: 'whisper-1' }
  const seen = []
  const fakeFetch = async (url, options = {}) => {
    assert.equal(String(url).endsWith('/audio/transcriptions'), true)
    const file = options.body.get('file')
    seen.push(file.name || file.filename || '')
    const index = seen.length
    return { ok: true, json: async () => ({ text: `part ${index} of the two minute note` }) }
  }
  const twoChunks = async () => [
    { bytes: Buffer.from([1]), mime: 'audio/wav', filename: 'chunk_000.wav' },
    { bytes: Buffer.from([2]), mime: 'audio/wav', filename: 'chunk_001.wav' },
    { bytes: Buffer.from([3]), mime: 'audio/wav', filename: 'chunk_002.wav' },
  ]
  const heard = await transcribeAudio(Buffer.from([9, 9, 9]), 'audio/ogg', config, fakeFetch, twoChunks)
  assert.equal(heard.ok, true)
  assert.equal(seen.length, 3)
  assert.equal(heard.text, 'part 1 of the two minute note part 2 of the two minute note part 3 of the two minute note')
})

test('a WhatsApp voice reply is re-encoded before upload', async () => {
  const original = Buffer.from([9, 8, 7, 6])
  const prepared = await prepareWhatsAppVoice(original, {
    commandExists: async () => true,
    runCommand: async (_command, args) => {
      const outPath = args[args.length - 1]
      const { writeFile } = await import('node:fs/promises')
      await writeFile(outPath, Buffer.from([1, 2, 3]))
      return { ok: true, stdout: '', stderr: '' }
    },
  })
  assert.equal(prepared.ok, true)
  assert.equal(prepared.converted, true)
  assert.deepEqual([...prepared.bytes], [1, 2, 3])
  assert.ok(prepared.bytes.length <= 512 * 1024)
})

test('ffmpeg readiness is a boolean and does not throw', async () => {
  assert.equal(typeof await ffmpegReady(), 'boolean')
})

test('audio prep does not send the original long note when ffmpeg is not installed', async () => {
  const chunks = await prepareAudioChunks(Buffer.from([1, 2, 3]), 'audio/ogg; codecs=opus', {
    commandExists: async () => false,
  })
  assert.equal(chunks.length, 0)
})

function pcmWav(seconds, { listChunk = false } = {}) {
  const sampleRate = 16000
  const pcm = Buffer.alloc(seconds * sampleRate * 2)
  const fmt = Buffer.alloc(16)
  fmt.writeUInt16LE(1, 0)
  fmt.writeUInt16LE(1, 2)
  fmt.writeUInt32LE(sampleRate, 4)
  fmt.writeUInt32LE(sampleRate * 2, 8)
  fmt.writeUInt16LE(2, 12)
  fmt.writeUInt16LE(16, 14)
  const list = listChunk ? Buffer.from('LIST\x04\x00\x00\x00INFO', 'binary') : Buffer.alloc(0)
  const header = Buffer.alloc(12 + 8 + fmt.length + list.length + 8)
  header.write('RIFF', 0)
  header.writeUInt32LE(header.length - 8 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(fmt.length, 16)
  fmt.copy(header, 20)
  let at = 20 + fmt.length
  if (list.length) {
    list.copy(header, at)
    at += list.length
  }
  header.write('data', at)
  header.writeUInt32LE(pcm.length, at + 4)
  return Buffer.concat([header, pcm])
}

test('a WAV longer than 45 seconds is split even when ffmpeg writes a LIST chunk', () => {
  const chunks = splitWavChunks(pcmWav(100, { listChunk: true }), 45)
  assert.equal(chunks.length, 3)
  assert.deepEqual(chunks.map((chunk) => chunk.filename), ['chunk_000.wav', 'chunk_001.wav', 'chunk_002.wav'])
  assert.equal(chunks.every((chunk) => chunk.mime === 'audio/wav' && chunk.bytes.toString('ascii', 0, 4) === 'RIFF'), true)
  const pcmBytes = (chunk) => chunk.bytes.length - 44
  assert.equal(pcmBytes(chunks[0]), 45 * 16000 * 2)
  assert.equal(pcmBytes(chunks[1]), 45 * 16000 * 2)
  assert.equal(pcmBytes(chunks[2]), 10 * 16000 * 2)
})
