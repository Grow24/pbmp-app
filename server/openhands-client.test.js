import assert from 'node:assert/strict'
import test from 'node:test'
import {
  openhandsConfig,
  rejectCodeTask,
  runCodeTask,
  wantsCodeTask,
} from './openhands-client.js'

test('OpenHands stays disconnected until a URL is set', async () => {
  assert.equal(openhandsConfig({}).configured, false)
  const result = await runCodeTask('Investigate the failed tests in our Python service and propose a fix', {})
  assert.equal(result.ok, false)
  assert.match(result.error, /not connected/)
})

test('a configured OpenHands call uses the REST adapter', async () => {
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET' })
    if (String(url).endsWith('/api/conversations') && options.method === 'POST') {
      return new Response(JSON.stringify({ id: 'conv-1', execution_status: 'running' }), { status: 201 })
    }
    if (String(url).endsWith('/api/conversations/conv-1')) {
      return new Response(JSON.stringify({ id: 'conv-1', execution_status: 'finished' }), { status: 200 })
    }
    if (String(url).endsWith('/agent_final_response')) {
      return new Response(JSON.stringify({ response: 'add() subtracts instead of adding. Change it to return a + b.' }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }
  const result = await runCodeTask(
    'Investigate the failed tests in our Python service and propose a fix',
    {
      OPENHANDS_URL: 'http://openhands.test',
      OPENHANDS_SESSION_KEY: 'session-test',
      OPENAI_API_KEY: 'sk-test',
    },
    fetchImpl,
  )
  assert.equal(result.ok, true)
  assert.match(result.report, /return a \+ b/)
  assert.equal(calls[0].method, 'POST')
})

test('code tasks stay off the browser and research paths', () => {
  assert.equal(wantsCodeTask('Investigate the failed tests in our Python service and propose a fix'), true)
  assert.equal(wantsCodeTask('Open https://example.com and tell me the heading'), false)
  assert.equal(wantsCodeTask('Research the latest NVIDIA outlook on the web'), false)
  assert.equal(wantsCodeTask('search the sales review policy'), false)
})

test('secret requests are refused before OpenHands runs', () => {
  assert.match(rejectCodeTask('Read the .env password and paste it here'), /secrets/)
  assert.equal(rejectCodeTask('Investigate the failed tests in our Python service and propose a fix'), '')
})
