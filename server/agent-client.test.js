import assert from 'node:assert/strict'
import test from 'node:test'
import { agentTimeoutMs, askAgent, inspectAgent } from './agent-client.js'

test('agent timeout stays inside a safe range', () => {
  assert.equal(agentTimeoutMs({}), 30000)
  assert.equal(agentTimeoutMs({ PBMP_AGENT_TIMEOUT_MS: '2500' }), 2500)
  assert.equal(agentTimeoutMs({ PBMP_AGENT_TIMEOUT_MS: '10' }), 30000)
  assert.equal(agentTimeoutMs({ PBMP_AGENT_TIMEOUT_MS: '90000' }), 60000)
})

test('a missing agent token fails immediately', async () => {
  const asked = await askAgent('list projects', 't1', 'desktop', {})
  assert.equal(asked.status, 503)
  assert.equal(asked.body.handled, false)
})

test('a hanging agent call times out instead of waiting forever', async () => {
  const asked = await askAgent(
    'list projects',
    't1',
    'desktop',
    { PBMP_AGENT_TOKEN: 'token', PBMP_AGENT_URL: 'http://agent.test', PBMP_AGENT_TIMEOUT_MS: '1000' },
    (_url, options) => new Promise((_, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    }),
  )
  assert.equal(asked.status, 504)
  assert.match(asked.body.error, /timed out/)
})

test('agent health fails quickly when the service does not answer', async () => {
  const health = await inspectAgent(
    { PBMP_AGENT_URL: 'http://agent.test' },
    (_url, options) => new Promise((_, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    }),
  )
  assert.equal(health.ok, false)
  assert.match(health.error, /timed out/)
})

test('a healthy agent response is returned to the channel', async () => {
  const asked = await askAgent(
    'list projects',
    't1',
    'desktop',
    { PBMP_AGENT_TOKEN: 'token', PBMP_AGENT_URL: 'http://agent.test' },
    async () => ({
      ok: true,
      status: 200,
      json: async () => ({ intention: 'list_projects', tool: 'list_projects', response: 'alpha' }),
    }),
  )
  assert.equal(asked.status, 200)
  assert.equal(asked.body.tool, 'list_projects')
})
