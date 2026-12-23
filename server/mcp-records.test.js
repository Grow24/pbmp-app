import assert from 'node:assert/strict'
import test from 'node:test'
import { pool } from './db.js'
import { normalizeTicketId, salesComparison } from './mcp-records.js'

test('a ticket id is read from the common written forms', async () => {
  assert.equal(normalizeTicketId('T-1001'), 'T-1001')
  assert.equal(normalizeTicketId('t 1001'), 'T-1001')
  assert.equal(normalizeTicketId('T1001'), 'T-1001')
  assert.equal(normalizeTicketId('ticket T-1001'), 'T-1001')
  assert.equal(normalizeTicketId('../etc'), '')
  assert.equal(normalizeTicketId(''), '')
})

test('sales comparison uses stored revenue and target only', async () => {
  assert.deepEqual(salesComparison({ revenue: 4200000, target_revenue: 5000000 }), {
    revenue: 4200000,
    target: 5000000,
    variance: -800000,
    shortfall: 800000,
    achievement_pct: 84,
  })
  assert.equal(salesComparison({ revenue: 100, target_revenue: 0 }).achievement_pct, null)
  await pool.end()
})
