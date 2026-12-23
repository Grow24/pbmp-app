import assert from 'node:assert/strict'
import test from 'node:test'
import { researchTopic, researcherConfig } from './research-client.js'

test('researcher stays disconnected until a URL is set', async () => {
  assert.equal(researcherConfig({}).configured, false)
  const result = await researchTopic('insurance AI', {})
  assert.equal(result.ok, false)
  assert.match(result.error, /not connected/)
})

test('a configured researcher call uses the injected adapter', async () => {
  const result = await researchTopic(
    'insurance AI',
    { GPT_RESEARCHER_MCP_URL: 'http://researcher.test/mcp' },
    async (topic, config) => ({ ok: true, topic, url: config.url, report: 'cited notes' }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.report, 'cited notes')
})
