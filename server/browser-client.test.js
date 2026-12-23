import assert from 'node:assert/strict'
import test from 'node:test'
import { browseWebsite, browserConfig, wantsBrowserTask } from './browser-client.js'

test('browser stays disconnected until a URL is set', async () => {
  assert.equal(browserConfig({}).configured, false)
  const result = await browseWebsite('Open https://example.com', {})
  assert.equal(result.ok, false)
  assert.match(result.error, /not connected/)
})

test('a configured browser call uses the injected adapter', async () => {
  const result = await browseWebsite(
    'Open https://example.com',
    { BROWSER_USE_MCP_URL: 'http://browser.test/mcp' },
    async (task, config) => ({ ok: true, task, url: config.url, report: 'Example Domain' }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.report, 'Example Domain')
})

test('opening a site is a browser task and web research is not', () => {
  assert.equal(wantsBrowserTask('Open https://example.com and tell me the heading'), true)
  assert.equal(wantsBrowserTask('Visit five competitors websites and collect their pricing'), true)
  assert.equal(wantsBrowserTask('Research the latest NVIDIA outlook on the web'), false)
  assert.equal(wantsBrowserTask('search the sales review policy'), false)
})
