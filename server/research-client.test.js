import assert from 'node:assert/strict'
import test from 'node:test'
import {
  pickResearchTool,
  researchArguments,
  researchQuery,
  wantsWebResearch,
  formatResearchPayload,
  researchReportText,
  researchTopic,
  researcherConfig,
  researcherTimeoutMs,
} from './research-client.js'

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

test('deep research is preferred and given a query argument', () => {
  assert.equal(pickResearchTool(['write_report', 'quick_search', 'deep_research']), 'deep_research')
  assert.deepEqual(researchArguments('deep_research', 'NVIDIA outlook'), { query: 'NVIDIA outlook' })
  assert.equal(researcherTimeoutMs({}), 90000)
  assert.equal(researcherTimeoutMs({ GPT_RESEARCHER_TIMEOUT_MS: '1000' }), 90000)
  assert.match(researchReportText({ content: [{ text: 'cited report' }] }), /cited report/)
})

test('a latest research question keeps the current year', () => {
  assert.equal(researchQuery('latest NVIDIA quarterly revenue', new Date('2026-12-23')), 'latest NVIDIA quarterly revenue 2026')
  assert.equal(researchQuery('NVIDIA revenue 2025'), 'NVIDIA revenue 2025')
})

test('a web research question stays off the stored policy path', () => {
  assert.equal(wantsWebResearch('Research the latest NVIDIA outlook on the web'), true)
  assert.equal(wantsWebResearch('search the sales review policy'), false)
})

test('a JSON researcher payload becomes a cited report', () => {
  const report = researchReportText({
    content: [{
      text: JSON.stringify({
        status: 'success',
        query: 'NVIDIA outlook',
        context: 'Demand stayed high. Source: None',
        source_urls: ['https://example.test/nvidia'],
      }),
    }],
  })
  assert.match(report, /Query: NVIDIA outlook/)
  assert.match(report, /Demand stayed high/)
  assert.match(report, /https:\/\/example.test\/nvidia/)
  assert.doesNotMatch(report, /"status":"success"/)
  assert.doesNotMatch(report, /Source: None/)
  assert.match(formatResearchPayload({ status: 'error', message: 'retriever failed' }), /retriever failed/)
})
