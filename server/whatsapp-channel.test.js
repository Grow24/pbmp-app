import assert from 'node:assert/strict'
import test from 'node:test'
import {
  alreadyHandledWhatsAppMessage,
  claimWhatsAppMessage,
  checkWhatsAppGraph,
  isWhatsAppStatusOnly,
  readWhatsAppStatuses,
  readWhatsAppTexts,
  sanitizeWhatsAppPhoneNumberId,
  sanitizeWhatsAppToken,
  whatsAppRecipient,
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
  assert.deepEqual(items, [{ from: '919800000000', text: 'list projects', choice: '', kind: 'text', id: 'wamid.1' }])
})

test('audio and video keep media ids and are not marked unsupported before speech', () => {
  const [audio] = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.audio',
            type: 'audio',
            audio: { id: 'media-audio-1', mime_type: 'audio/ogg; codecs=opus', voice: true },
          }],
        },
      }],
    }],
  })
  assert.equal(audio.kind, 'audio')
  assert.equal(audio.unsupported, false)
  assert.equal(audio.media.id, 'media-audio-1')
  assert.equal(audio.media.voice, true)

  const [video] = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.video',
            type: 'video',
            video: { id: 'media-video-1', mime_type: 'video/mp4', caption: 'list projects' },
          }],
        },
      }],
    }],
  })
  assert.equal(video.kind, 'video')
  assert.equal(video.text, 'list projects')
  assert.equal(video.unsupported, false)
  assert.equal(video.media.id, 'media-video-1')
})

test('an image reply uses the WhatsApp phone id when the sender phone is present', () => {
  assert.equal(whatsAppRecipient({ from: '919800000000', from_user_id: 'IN.123' }, [{ wa_id: '919800000000' }]), '919800000000')
  assert.equal(whatsAppRecipient({ from_user_id: 'IN.123' }, [{ wa_id: '919800000000' }]), '919800000000')
})

test('a failed delivery status keeps the Meta error code', () => {
  const [status] = readWhatsAppStatuses({
    entry: [{
      changes: [{
        value: {
          statuses: [{
            id: 'wamid.out',
            status: 'failed',
            errors: [{ code: 131026, title: 'Message undeliverable' }],
          }],
        },
      }],
    }],
  })
  assert.equal(status.id, 'wamid.out')
  assert.equal(status.status, 'failed')
  assert.equal(status.errorCode, 131026)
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

test('claim marks a wamid before slow work so retries are dropped', () => {
  assert.equal(claimWhatsAppMessage('wamid.claim-early'), true)
  assert.equal(claimWhatsAppMessage('wamid.claim-early'), false)
  assert.equal(alreadyHandledWhatsAppMessage('wamid.claim-early'), true)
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

test('token and phone id sanitizers strip quotes, bearer prefixes, and punctuation', () => {
  assert.equal(sanitizeWhatsAppToken('  "Bearer EAA123"  '), 'EAA123')
  assert.equal(sanitizeWhatsAppPhoneNumberId(' +1 433-687-903-170137 '), '1433687903170137')
  assert.equal(whatsAppReady({
    WHATSAPP_VERIFY_TOKEN: ' desk-token ',
    WHATSAPP_TOKEN: '"EAA123"',
    WHATSAPP_PHONE_NUMBER_ID: '1433-6879-03170137',
  }).ready, true)
})

test('graph check reports Meta errors without returning the token', async () => {
  const env = {
    WHATSAPP_TOKEN: 'secret-token-value',
    WHATSAPP_PHONE_NUMBER_ID: '1433687903170137',
  }
  const fakeFetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { code: 100, type: 'OAuthException', message: 'Unsupported get request' } }),
  })
  const graph = await checkWhatsAppGraph(env, fakeFetch)
  assert.equal(graph.ok, false)
  assert.equal(graph.status, 400)
  assert.equal(graph.phoneNumberId, '1433687903170137')
  assert.equal(graph.error.code, 100)
  assert.equal(JSON.stringify(graph).includes('secret-token-value'), false)
})
