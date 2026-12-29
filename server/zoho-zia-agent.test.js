import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatWhatsAppDealReply,
  readWhatsAppZohoDealAnalyzer,
  resetZohoTokenCache,
  resolveZohoDealCommand,
  runWhatsAppZohoDealAnalyzer,
  triggerZohoDealAnalyzer,
  whatsAppDealAnalyzerAllowed,
  zohoDealAnalyzerUsage,
  zohoZiaReady,
} from './zoho-zia-agent.js'
import { findDealInMemory, seedKnownDeals } from './zoho-deal-directory.js'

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
    subject: '',
  })
  assert.equal(readWhatsAppZohoDealAnalyzer('Analyze deal King').subject, 'King')
  assert.equal(readWhatsAppZohoDealAnalyzer('Please analyse the deal Benton.').subject, 'Benton')
  assert.equal(readWhatsAppZohoDealAnalyzer('Deal analyzer 1499 2480 0000 0550 192').recordId, '1499248000000550192')
  assert.equal(readWhatsAppZohoDealAnalyzer('Deal analyzer 4876271000000527001').recordId, '4876271000000527001')
})

test('usage text uses the live Benton and King examples', () => {
  const usage = zohoDealAnalyzerUsage()
  assert.equal(usage.includes('Analyze deal Benton'), true)
  assert.equal(usage.includes('Analyze deal King'), true)
  assert.equal(usage.includes('1499248000000550192'), true)
  assert.equal(usage.includes('4876271000000527001'), false)
})

test('missing Zoho keys keep the agent disconnected', () => {
  const ready = zohoZiaReady({})
  assert.equal(ready.ready, false)
  assert.equal(ready.missing.includes('ZOHO_CLIENT_ID'), true)
})

test('WhatsApp trigger refreshes a Zoho token and returns the agent reply', async () => {
  resetZohoTokenCache()
  seedKnownDeals()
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
  assert.equal(body.systemArgs.getDealById.record_id, '1499248000000550201')
})

test('a deal name resolves to the known CRM record id', async () => {
  seedKnownDeals()
  const resolved = await resolveZohoDealCommand(readWhatsAppZohoDealAnalyzer('Analyze deal Benton'))
  assert.equal(resolved.ok, true)
  assert.equal(resolved.command.recordId, '1499248000000550192')
  assert.equal(findDealInMemory('Chanay').match.recordId, '1499248000000550193')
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

test('WhatsApp deal replies drop markdown tables and hashes', () => {
  const formatted = formatWhatsAppDealReply([
    '# Deal Analysis: Benton',
    '| **Field** | **Value** |',
    '| :--- | :--- |',
    '| **Deal Name** | Benton |',
    '**AI Deal Score: 15/100**',
  ].join('\n'))
  assert.equal(formatted.includes('#'), false)
  assert.equal(formatted.includes('|'), false)
  assert.equal(formatted.includes('Deal Name: Benton'), true)
  assert.equal(formatted.includes('*AI Deal Score: 15/100*'), true)
})

test('deal analyzer allowlist stays open until senders are set', () => {
  assert.equal(whatsAppDealAnalyzerAllowed('919800000000', {}), true)
  assert.equal(whatsAppDealAnalyzerAllowed('919800000000', {
    WHATSAPP_DEAL_ANALYZER_SENDERS: '919800000000, 9370481881',
  }), true)
  assert.equal(whatsAppDealAnalyzerAllowed('919811111111', {
    WHATSAPP_DEAL_ANALYZER_SENDERS: '919800000000',
  }), false)
})
