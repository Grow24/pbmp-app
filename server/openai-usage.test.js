import assert from 'node:assert/strict'
import test from 'node:test'
import { formatUsageReply, usagePageUrl, wantsUsageReport } from './openai-usage.js'

test('usage phrases are exact monitoring requests', () => {
  assert.equal(wantsUsageReport('token usage'), true)
  assert.equal(wantsUsageReport('Remaining balance'), true)
  assert.equal(wantsUsageReport('usage and balance'), true)
  assert.equal(wantsUsageReport('list projects'), false)
  assert.equal(wantsUsageReport('Connect to OpenAI (grow24.ai.collaboration@gmail.com)'), false)
})

test('the usage reply does not invent a remaining balance', () => {
  const reply = formatUsageReply({
    recordedToday: { requests: 1, promptTokens: 10, completionTokens: 4, totalTokens: 14 },
    recordedWeek: { requests: 1, promptTokens: 10, completionTokens: 4, totalTokens: 14 },
    organization: { configured: false, ok: false, week: null, today: null, costWeek: null },
    balance: { ok: false, available: null, granted: null, used: null },
    pageUrl: usagePageUrl(),
  })
  assert.match(reply, /14 total tokens/)
  assert.match(reply, /Remaining balance was not returned by OpenAI/)
  assert.equal(reply.includes('Remaining balance returned by OpenAI'), false)
  assert.equal(usagePageUrl(), 'https://www.pbmp.grow24.ai/usage')
})
