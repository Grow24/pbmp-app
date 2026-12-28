import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readWhatsAppZohoDealAnalyzer,
  resetZohoTokenCache,
  runWhatsAppZohoDealAnalyzer,
  triggerZohoDealAnalyzer,
  zohoZiaReady,
} from './zoho-zia-agent.js'

const readyEnv = {
  ZOHO_CLIENT_ID: 'client',
  ZOHO_CLIENT_SECRET: 'secret',
  ZOHO_REFRESH_TOKEN: 'refresh',
  ZOHO_ZIA_ORG_ID: 'org-1',
  ZOHO_ZIA_AGENT_ID: 'agent-1',
  ZOHO_ZIA_AGENT_VERSION_ID: 'version-1',
  ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.in',
  ZOHO_ZIA_QUERY_URL: 'https://agents.zoho.in/ziaagents/api/v1/agents/agent-1/trigger',
}

test('WhatsApp Deal Analyzer commands are recognized', () => {
  assert.equal(readWhatsAppZohoDealAnalyzer('list projects'), null)
  assert.deepEqual(readWhatsAppZohoDealAnalyzer('Zoho deal analyzer'), {
    action: 'usage',
    query: '',
    recordId: '',
  })
  assert.equal(readWhatsAppZohoDealAnalyzer('Analyze deal King').subject, 'King')
  assert.equal(readWhatsAppZohoDealAnalyzer('Deal analyzer 4876271000000527001').recordId, '4876271000000527001')
})

test('missing Zoho keys keep the agent disconnected', () => {
  const ready = zohoZiaReady({})
  assert.equal(ready.ready, false)
  assert.equal(ready.missing.includes('ZOHO_CLIENT_ID'), true)
})

test('WhatsApp trigger refreshes a Zoho token and returns the agent reply', async () => {
  resetZohoTokenCache()
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options })
    if (String(url).includes('/oauth/v2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'access-1', expires_in: 3600 }),
      }
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: { response: 'Win probability is 62%. Next action: call the buyer.' } }),
    }
  }
  const reply = await runWhatsAppZohoDealAnalyzer('Analyze deal King', readyEnv, fetchImpl)
  assert.equal(reply.includes('Win probability is 62%'), true)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].options.headers['X-ZIAAGENTS-ORG'], 'org-1')
  assert.equal(calls[1].url, readyEnv.ZOHO_ZIA_QUERY_URL)
  const body = JSON.parse(calls[1].options.body)
  assert.equal(body.query.includes('King'), true)
})

test('a deal id is passed as Zoho systemArgs', async () => {
  resetZohoTokenCache()
  let queryBody = null
  const fetchImpl = async (url, options = {}) => {
    if (String(url).includes('/oauth/v2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ access_token: 'access-1', expires_in: 3600 }),
      }
    }
    queryBody = JSON.parse(options.body)
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: { response: 'Deal looks healthy.' } }),
    }
  }
  const result = await triggerZohoDealAnalyzer(
    readWhatsAppZohoDealAnalyzer('Deal analyzer 4876271000000527001'),
    readyEnv,
    fetchImpl,
  )
  assert.equal(result.ok, true)
  assert.deepEqual(queryBody.systemArgs.getDealById, {
    record_id: '4876271000000527001',
  })
  assert.deepEqual(queryBody.systemArgs.getEmailsForDeal, {
    record_id: '4876271000000527001',
  })
})
