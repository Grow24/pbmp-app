import assert from 'node:assert/strict'
import test from 'node:test'
import {
  callingUnavailableReply,
  sampleVoiceScript,
  synthesizeVoice,
  transcribeAudio,
  videoReplyUnavailableReply,
  wantsCalling,
  wantsVideoReply,
  wantsVoiceReply,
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
  const heard = await transcribeAudio(Buffer.from([1]), 'audio/ogg', config, fakeFetch)
  assert.equal(heard.ok, true)
  assert.equal(heard.text, 'list projects')
  const spoken = await synthesizeVoice(sampleVoiceScript(), config, fakeFetch)
  assert.equal(spoken.ok, true)
  assert.equal(spoken.mime, 'audio/ogg')
  assert.deepEqual([...spoken.bytes], [9, 8, 7])
  assert.equal(JSON.stringify(heard).includes('secret-key'), false)
  assert.equal(JSON.stringify(spoken).includes('secret-key'), false)
})
