import assert from 'node:assert/strict'
import test from 'node:test'
import { mediaFromMessage, downloadWhatsAppMedia, isWhatsAppImageMedia, sniffImageMime } from './whatsapp-media.js'
import { readWhatsAppTexts } from './whatsapp-channel.js'

test('a jpeg sent as a WhatsApp document is still an image question', () => {
  const [item] = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.docimg',
            type: 'document',
            document: {
              id: 'media-jpeg',
              mime_type: 'image/jpeg',
              filename: 'WhatsApp Image 2026-12-19 at 10.01.25 PM.jpeg',
              caption: 'what is in this image?',
            },
          }],
        },
      }],
    }],
  })
  assert.equal(item.kind, 'document')
  assert.equal(item.text, 'what is in this image?')
  assert.equal(item.media.id, 'media-jpeg')
  assert.equal(item.media.filename, 'WhatsApp Image 2026-12-19 at 10.01.25 PM.jpeg')
  assert.equal(isWhatsAppImageMedia(item), true)
  assert.equal(isWhatsAppImageMedia({
    kind: 'document',
    media: { id: 'media-pdf', mime: 'application/pdf', kind: 'document' },
  }), false)
  assert.equal(isWhatsAppImageMedia({
    kind: 'document',
    media: { id: 'media-jpeg-name', mime: '', filename: 'WhatsApp Image 2026-12-19 at 10.01.25 PM.jpeg', kind: 'document' },
  }), true)
  assert.equal(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
})

test('an audio webhook keeps the media id without returning the token', () => {
  const media = mediaFromMessage({
    type: 'audio',
    audio: { id: 'media-99', mime_type: 'audio/ogg', voice: true },
  })
    assert.deepEqual(media, {
    id: 'media-99',
    mime: 'audio/ogg',
    filename: '',
    url: '',
    kind: 'audio',
    voice: true,
  })
})

test('media download uses the Graph lookup then fetches the short-lived url', async () => {
  const calls = []
  const fakeFetch = async (url, options = {}) => {
    calls.push({
      url: String(url),
      auth: options.headers?.Authorization || '',
      agent: options.headers?.['User-Agent'] || '',
    })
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
  assert.equal(calls[1].agent, 'curl/8.5.0')
  assert.equal(JSON.stringify(result).includes('secret-token'), false)
})

test('media download rejects an HTML page instead of treating it as the file', async () => {
  const fakeFetch = async (url) => {
    if (String(url).includes('/media-html')) {
      return {
        ok: true,
        json: async () => ({ url: 'https://example.test/file.jpeg', mime_type: 'image/jpeg' }),
      }
    }
    return {
      ok: true,
      headers: { get: () => 'text/html' },
      arrayBuffer: async () => Buffer.from('<html>login</html>'),
    }
  }
  const result = await downloadWhatsAppMedia('media-html', {
    WHATSAPP_TOKEN: 'secret-token',
    WHATSAPP_PHONE_NUMBER_ID: '123',
  }, fakeFetch)
  assert.equal(result.ok, false)
  assert.equal(result.error.message, 'media_download_not_a_file')
})

test('media download uses the webhook url when the media id lookup fails', async () => {
  const calls = []
  const fakeFetch = async (url) => {
    calls.push(String(url))
    if (String(url).includes('/media-88')) {
      return { ok: false, status: 404, json: async () => ({ error: { message: 'missing' } }) }
    }
    return {
      ok: true,
      headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]).buffer,
    }
  }
  const result = await downloadWhatsAppMedia('media-88', {
    WHATSAPP_TOKEN: 'secret-token',
    WHATSAPP_PHONE_NUMBER_ID: '123',
  }, fakeFetch, { url: 'https://example.test/webhook.jpeg' })
  assert.equal(result.ok, true)
  assert.equal(result.mime, 'image/jpeg')
  assert.equal(calls.at(-1), 'https://example.test/webhook.jpeg')
  assert.equal(JSON.stringify(result).includes('secret-token'), false)
})
