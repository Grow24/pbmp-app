import assert from 'node:assert/strict'
import test from 'node:test'
import { pool } from './db.js'
import { normalizeTicketId } from './mcp-records.js'

test('a ticket id is read from the common written forms', async () => {
  assert.equal(normalizeTicketId('T-1001'), 'T-1001')
  assert.equal(normalizeTicketId('t 1001'), 'T-1001')
  assert.equal(normalizeTicketId('T1001'), 'T-1001')
  assert.equal(normalizeTicketId('ticket T-1001'), 'T-1001')
  assert.equal(normalizeTicketId('../etc'), '')
  assert.equal(normalizeTicketId(''), '')
  await pool.end()
})
