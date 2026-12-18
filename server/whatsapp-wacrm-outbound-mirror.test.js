import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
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

test('outbound mirror stays off without secrets', () => {
  assert.equal(
    shouldMirrorOutboundToWacrm({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
    }),
    false,
  )
  assert.equal(
    shouldMirrorOutboundToWacrm({
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
      META_APP_SECRET: 'meta-app-secret',
    }),
    true,
  )
})

test('outbound mirror signs body with META_APP_SECRET', async () => {
  const calls = []
  const secret = 'meta-app-secret'
  const result = await mirrorOutboundToWacrm(
    { phone: '919096794848', text: 'Hello back', waMessageId: 'wamid.1' },
    {
      WACRM_WEBHOOK_URL: 'https://wacrm.grow24.ai/api/whatsapp/webhook',
      META_APP_SECRET: secret,
      WACRM_MIRROR_SECRET: 'shared-secret',
    },
    async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, text: async () => '' }
    },
  )
  assert.equal(result.ok, true)
  assert.equal(calls[0].url, 'https://wacrm.grow24.ai/api/whatsapp/mirror-outbound')
  const raw = calls[0].init.body
  const expected =
    'sha256=' + createHmac('sha256', secret).update(raw, 'utf8').digest('hex')
  assert.equal(calls[0].init.headers['X-Hub-Signature-256'], expected)
  assert.equal(calls[0].init.headers['X-Pbmp-Mirror-Secret'], 'shared-secret')
  assert.deepEqual(JSON.parse(raw), {
    phone: '919096794848',
    text: 'Hello back',
    wa_message_id: 'wamid.1',
  })
})
