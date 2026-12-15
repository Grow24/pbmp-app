import assert from 'node:assert/strict'
import test from 'node:test'
import { mediaFromMessage, downloadWhatsAppMedia } from './whatsapp-media.js'

test('an audio webhook keeps the media id without returning the token', () => {
  const media = mediaFromMessage({
    type: 'audio',
    audio: { id: 'media-99', mime_type: 'audio/ogg', voice: true },
  })
  assert.deepEqual(media, {
    id: 'media-99',
    mime: 'audio/ogg',
    kind: 'audio',
    voice: true,
  })
})

test('media download uses the Graph lookup then fetches the short-lived url', async () => {
  const calls = []
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url: String(url), auth: options.headers?.Authorization || '' })
    if (String(url).includes('/media-77')) {
      return {
        ok: true,
        json: async () => ({ url: 'https://example.test/file.ogg', mime_type: 'audio/ogg' }),
      }
    }
    return {
      ok: true,
      headers: { get: () => 'audio/ogg' },
      arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer,
    }
  }
  const result = await downloadWhatsAppMedia('media-77', {
    WHATSAPP_TOKEN: 'secret-token',
    WHATSAPP_PHONE_NUMBER_ID: '123',
  }, fakeFetch)
  assert.equal(result.ok, true)
  assert.equal(result.mime, 'audio/ogg')
  assert.deepEqual([...result.bytes], [1, 2, 3])
  assert.equal(calls[0].url.includes('media-77'), true)
  assert.equal(calls[0].url.includes('phone_number_id=123'), true)
  assert.equal(calls[1].url, 'https://example.test/file.ogg')
  assert.equal(JSON.stringify(result).includes('secret-token'), false)
})
