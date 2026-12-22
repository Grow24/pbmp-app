import assert from 'node:assert/strict'
import test from 'node:test'
import {
  answerWhatsAppApiCall,
  parseLooseObject,
  pickApiOutput,
  readWhatsAppApiCall,
  resolveApiUrl,
} from './whatsapp-api-call.js'

test('the WhatsApp API line reads provider, api, input, and output', () => {
  const call = readWhatsAppApiCall('OpenAI billing/Credit_grants {} {credit_summary}')
  assert.equal(call.providerId, 'openai')
  assert.equal(call.api, 'billing/Credit_grants')
  assert.deepEqual(call.input, {})
  assert.deepEqual(call.output, { credit_summary: true })
  assert.equal(readWhatsAppApiCall('list projects'), null)
  assert.equal(readWhatsAppApiCall('Connect to OpenAI (grow24.ai.collaboration@gmail.com)'), null)
})

test('bare output keys and JSON input are both accepted', () => {
  assert.deepEqual(parseLooseObject('{credit_summary, total_available}'), {
    credit_summary: true,
    total_available: true,
  })
  assert.deepEqual(parseLooseObject('{"model":"gpt-4o-mini"}'), { model: 'gpt-4o-mini' })
})

test('OpenAI billing credit grants resolves to the dashboard path', () => {
  const call = readWhatsAppApiCall('OpenAI billing/Credit_grants {}')
  assert.equal(resolveApiUrl(call).href, 'https://api.openai.com/v1/dashboard/billing/credit_grants')
  const foreign = readWhatsAppApiCall('OpenAI https://example.com/v1/models {}')
  assert.throws(() => resolveApiUrl(foreign), /own API host/)
})

test('requested output keys are taken from the API response', () => {
  const selected = pickApiOutput({
    total_available: 12,
    total_granted: 20,
    total_used: 8,
  }, { credit_summary: true })
  assert.deepEqual(selected.picked.credit_summary, {
    total_available: 12,
    total_granted: 20,
    total_used: 8,
  })
  assert.deepEqual(selected.missing, [])
})

test('a missing provider key is reported without calling the API', async () => {
  const reply = await answerWhatsAppApiCall(
    'Anthropic v1/models {}',
    {},
    async () => {
      throw new Error('fetch should not run')
    },
  )
  assert.match(reply, /Anthropic key is not set on this server/)
})

test('an API reply returns the full response when no output keys are given', async () => {
  const reply = await answerWhatsAppApiCall(
    'OpenAI billing/Credit_grants {}',
    { OPENAI_API_KEY: 'test-key' },
    async (url) => {
      assert.equal(String(url), 'https://api.openai.com/v1/dashboard/billing/credit_grants')
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ total_available: 4, total_granted: 10, total_used: 6 }),
      }
    },
  )
  assert.match(reply, /Status: 200/)
  assert.match(reply, /"total_available": 4/)
})
