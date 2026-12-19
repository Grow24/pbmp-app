import assert from 'node:assert/strict'
import test from 'node:test'
import {
  callingUnavailableReply,
  prepareAudioChunks,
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

test('ffmpeg readiness is a boolean and does not throw', async () => {
  assert.equal(typeof await ffmpegReady(), 'boolean')
})

test('audio prep keeps the original note when ffmpeg is not installed', async () => {
  const chunks = await prepareAudioChunks(Buffer.from([1, 2, 3]), 'audio/ogg; codecs=opus', {
    commandExists: async () => false,
  })
  assert.equal(chunks.length, 1)
  assert.equal(chunks[0].filename, 'note.ogg')
  assert.deepEqual([...chunks[0].bytes], [1, 2, 3])
})
