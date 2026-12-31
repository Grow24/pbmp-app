import assert from 'node:assert/strict'
import test from 'node:test'
import { readHarnessDecision, wantsHarness } from './agent-harness.js'
import { askHarness, harnessTimeoutMs } from './agent-client.js'

test('travel and approval questions go to the harness', () => {
  assert.equal(wantsHarness('Plan a five-day Goa holiday under 1 lakh'), true)
  assert.equal(wantsHarness('Book me a holiday in Goa'), true)
  assert.equal(wantsHarness('Approve booking'), true)
  assert.equal(wantsHarness('list projects'), false)
  assert.equal(wantsHarness('Analyze opportunity United Oil'), false)
  assert.equal(readHarnessDecision('Approve booking'), 'approve')
  assert.equal(readHarnessDecision('Reject booking'), 'reject')
})

test('harness timeout stays long enough for specialist work', () => {
  assert.equal(harnessTimeoutMs({}), 90000)
  assert.equal(harnessTimeoutMs({ PBMP_HARNESS_TIMEOUT_MS: '45000' }), 45000)
  assert.equal(harnessTimeoutMs({ PBMP_HARNESS_TIMEOUT_MS: '10' }), 90000)
  assert.equal(harnessTimeoutMs({ PBMP_HARNESS_TIMEOUT_MS: '180000' }), 120000)
})

test('a missing agent token fails the harness immediately', async () => {
  const asked = await askHarness('Plan a Goa holiday', 't1', 'desktop', {})
  assert.equal(asked.status, 503)
  assert.equal(asked.body.handled, false)
})
