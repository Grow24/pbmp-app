import assert from 'node:assert/strict'
import test from 'node:test'
import { inboxKeyConfigured, inboxKeyMatches } from './whatsapp-inbox.js'

test('inbox stays closed until a key is configured', () => {
  assert.equal(inboxKeyConfigured({}), false)
  assert.equal(inboxKeyConfigured({ WHATSAPP_INBOX_KEY: 'desk-inbox' }), true)
})

test('inbox key matches only the configured value', () => {
  const env = { WHATSAPP_INBOX_KEY: 'desk-inbox' }
  assert.equal(inboxKeyMatches('desk-inbox', env), true)
  assert.equal(inboxKeyMatches('other', env), false)
  assert.equal(inboxKeyMatches('', env), false)
})
