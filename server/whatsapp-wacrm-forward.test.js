import assert from 'node:assert/strict'
import test from 'node:test'
import {
  forwardWhatsAppWebhookToWacrm,
  shouldForwardWhatsAppWebhook,
  wacrmWebhookUrl,
} from './whatsapp-wacrm-forward.js'

test('forward stays off until WACRM_WEBHOOK_URL is set', () => {
  assert.equal(wacrmWebhookUrl({}), '')
  assert.equal(shouldForwardWhatsAppWebhook({}), false)
  assert.equal(
    wacrmWebhookUrl({ WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook/' }),
    'https://wacrm.grow24.ai/api/whatsapp/webhook',
  )
  assert.equal(shouldForwardWhatsAppWebhook({ WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook' }), true)
})

test('forward posts the raw Meta body and signature without calling Graph messages', async () => {
  const raw = Buffer.from('{"object":"whatsapp_business_account","entry":[]}')
  const calls = []
  const fakeFetch = async (url, options = {}) => {
    calls.push({
      url: String(url),
      method: options.method,
      headers: options.headers,
      body: Buffer.isBuffer(options.body) ? options.body : Buffer.from(String(options.body || '')),
    })
    return { ok: true, status: 200, text: async () => '' }
  }
  const req = {
    rawBody: raw,
    body: { object: 'whatsapp_business_account', entry: [] },
    get: (name) => {
      if (name === 'content-type') return 'application/json'
      if (name === 'x-hub-signature-256') return 'sha256=test-signature'
      return ''
    },
  }
  const result = await forwardWhatsAppWebhookToWacrm(
    req,
    { WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook' },
    fakeFetch,
  )
  assert.equal(result.ok, true)
  assert.equal(result.skipped, false)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://wacrm.grow24.ai/api/whatsapp/webhook')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].headers['X-Hub-Signature-256'], 'sha256=test-signature')
  assert.equal(calls[0].headers['X-Pbmp-Webhook-Forward'], '1')
  assert.deepEqual([...calls[0].body], [...raw])
  assert.equal(calls[0].url.includes('graph.facebook.com'), false)
  assert.equal(String(calls[0].url).includes('/messages'), false)
})

test('missing URL skips forward and does not fetch', async () => {
  let called = false
  const result = await forwardWhatsAppWebhookToWacrm(
    { body: {}, get: () => '' },
    {},
    async () => {
      called = true
      return { ok: true, status: 200, text: async () => '' }
    },
  )
  assert.equal(result.skipped, true)
  assert.equal(called, false)
})
