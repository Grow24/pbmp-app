import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mirrorOutboundToWacrm,
  shouldMirrorOutboundToWacrm,
  wacrmOutboundMirrorUrl,
} from './whatsapp-wacrm-outbound-mirror.js'

test('outbound mirror URL is derived from webhook URL', () => {
  assert.equal(
    wacrmOutboundMirrorUrl({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook/',
    }),
    'https://wacrm.grow24.ai/api/whatsapp/mirror-outbound',
  )
})

test('outbound mirror stays off without secret', () => {
  assert.equal(
    shouldMirrorOutboundToWacrm({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
    }),
    false,
  )
  assert.equal(
    shouldMirrorOutboundToWacrm({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
      WACRM_MIRROR_SECRET: 'shared-secret',
    }),
    true,
  )
  assert.equal(
    shouldMirrorOutboundToWacrm({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
      META_APP_SECRET: 'meta-app-secret',
    }),
    true,
  )
})

test('outbound mirror posts phone+text with secret header', async () => {
  const calls = []
  const result = await mirrorOutboundToWacrm(
    { phone: '919096794848', text: 'Hello back', waMessageId: 'wamid.1' },
    {
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
      WACRM_MIRROR_SECRET: 'shared-secret',
    },
    async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, text: async () => '' }
    },
  )
  assert.equal(result.ok, true)
  assert.equal(calls[0].url, 'https://wacrm.grow24.ai/api/whatsapp/mirror-outbound')
  assert.equal(calls[0].init.headers['X-Pbmp-Mirror-Secret'], 'shared-secret')
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    phone: '919096794848',
    text: 'Hello back',
    wa_message_id: 'wamid.1',
  })
})
