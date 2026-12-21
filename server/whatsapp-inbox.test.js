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

test('a WhatsApp thread query keeps the newest messages, not the oldest ones', async () => {
  const { listWhatsAppThread } = await import('./whatsapp-inbox.js')
  let sql = ''
  let params = []
  const pool = {
    query: async (statement, values) => {
      sql = statement
      params = values
      return [[{
        public_id: 'm2',
        sender: '919800000000',
        direction: 'in',
        text: 'Explain a blue house',
        sent: null,
        created_at: '2026-12-21',
      }]]
    },
  }
  const rows = await listWhatsAppThread(pool, '919800000000', 16)
  assert.match(sql, /ORDER BY id DESC/)
  assert.match(sql, /ORDER BY id ASC/)
  assert.deepEqual(params, ['919800000000', 16])
  assert.equal(rows[0].text, 'Explain a blue house')
})
