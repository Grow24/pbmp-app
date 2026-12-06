import assert from 'node:assert/strict'
import test from 'node:test'
import {
  alreadyHandledWhatsAppMessage,
  isWhatsAppStatusOnly,
  readWhatsAppTexts,
  rememberWhatsAppMessage,
  verifyWhatsAppChallenge,
  whatsAppReady,
} from './whatsapp-channel.js'

test('a Meta text message is read without needing the phone token', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{ from: '919800000000', id: 'wamid.1', text: { body: 'list projects' } }],
        },
      }],
    }],
  })
  assert.deepEqual(items, [{ from: '919800000000', text: 'list projects', id: 'wamid.1' }])
})

test('a delivery receipt is ignored', () => {
  assert.equal(isWhatsAppStatusOnly({
    entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'delivered' }] } }] }],
  }), true)
})

test('the same Meta message is not handled twice', () => {
  assert.equal(alreadyHandledWhatsAppMessage('wamid.once'), false)
  rememberWhatsAppMessage('wamid.once')
  assert.equal(alreadyHandledWhatsAppMessage('wamid.once'), true)
})

test('verify accepts only the configured token', () => {
  const env = { WHATSAPP_VERIFY_TOKEN: 'desk-token' }
  assert.deepEqual(
    verifyWhatsAppChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'desk-token', 'hub.challenge': '99' }, env),
    { ok: true, challenge: '99' },
  )
  assert.equal(verifyWhatsAppChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'other', 'hub.challenge': '99' }, env).ok, false)
})

test('readiness names the three missing values and not their contents', () => {
  const ready = whatsAppReady({})
  assert.equal(ready.ready, false)
  assert.deepEqual(ready.missing, ['WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'])
  assert.equal(JSON.stringify(ready).includes('secret-value'), false)
})
