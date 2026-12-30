import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatWhatsAppOpportunityReply,
  readWhatsAppSalesforceCoach,
  resetSalesforceTokenCache,
  resolveSalesforceOpportunityCommand,
  runWhatsAppSalesforceCoach,
  salesforceAgentReady,
  salesforceSalesCoachUsage,
  triggerSalesforceSalesCoach,
  whatsAppSalesforceCoachAllowed,
} from './salesforce-agent.js'

const readyEnv = {
  SALESFORCE_MY_DOMAIN: 'pbmp-demo.my.salesforce.com',
  SALESFORCE_CLIENT_ID: 'client',
  SALESFORCE_CLIENT_SECRET: 'secret',
  SALESFORCE_AGENT_ID: '0Xx000000000001AAA',
}

test('WhatsApp Opportunity Analyzer commands are recognized', () => {
  assert.equal(readWhatsAppSalesforceCoach('Analyze deal Benton'), null)
  assert.deepEqual(readWhatsAppSalesforceCoach('Salesforce sales coach'), {
    action: 'usage',
    query: '',
    recordId: '',
    subject: '',
  })
  assert.equal(readWhatsAppSalesforceCoach('Salesforce opportunity analyzer').action, 'usage')
  assert.equal(readWhatsAppSalesforceCoach('Analyze opportunity GenePoint Standby Generator').subject, 'GenePoint Standby Generator')
  assert.equal(readWhatsAppSalesforceCoach('Please analyse the opportunity United Oil Office Portable Generators.').subject, 'United Oil Office Portable Generators')
  assert.equal(readWhatsAppSalesforceCoach('Analyze opportunity 006XXXXXXXXXXXXXXX').recordId, '006XXXXXXXXXXXXXXX')
})

test('usage text uses the sample Salesforce opportunities', () => {
  const usage = salesforceSalesCoachUsage()
  assert.equal(usage.includes('Salesforce Opportunity Analyzer is ready.'), true)
  assert.equal(usage.includes('Salesforce opportunity analyzer'), true)
  assert.equal(usage.includes('Analyze opportunity United Oil Office Portable Generators'), true)
  assert.equal(usage.includes('Analyze opportunity GenePoint Standby Generator'), true)
  assert.equal(salesforceSalesCoachUsage({ ready: false }).includes('is ready'), false)
})

test('missing Salesforce keys keep the agent disconnected', () => {
  const ready = salesforceAgentReady({})
  assert.equal(ready.ready, false)
  assert.equal(ready.missing.includes('SALESFORCE_CLIENT_ID'), true)
})

test('WhatsApp trigger starts a Salesforce session and returns the agent reply', async () => {
  resetSalesforceTokenCache()
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET', options })
    if (String(url).includes('/services/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          access_token: 'access-1',
          instance_url: 'https://pbmp-demo.my.salesforce.com',
          expires_in: 3600,
        }),
      }
    }
    if (String(url).includes('/query?q=')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          records: [{ Id: '006XXXXXXXXXXXXXXX', Name: 'GenePoint Standby Generator', StageName: 'Prospecting' }],
        }),
      }
    }
    if (String(url).includes('/sessions') && options.method === 'POST' && !String(url).includes('/messages')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ sessionId: 'session-1' }),
      }
    }
    if (String(url).includes('/messages')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          messages: [{ type: 'Inform', message: 'Stage is Prospecting. Next action: confirm budget.' }],
        }),
      }
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({}) }
  }
  const reply = await runWhatsAppSalesforceCoach('Analyze opportunity GenePoint Standby Generator', readyEnv, fetchImpl)
  assert.equal(reply.includes('Next action: confirm budget'), true)
  assert.equal(calls.some((call) => call.url.includes('/agents/0Xx000000000001AAA/sessions')), true)
  const messageCall = calls.find((call) => call.url.includes('/sessions/session-1/messages'))
  const body = JSON.parse(messageCall.options.body)
  assert.equal(body.message.text.includes('006XXXXXXXXXXXXXXX'), true)
  assert.equal(body.message.text.includes('Get Record Details'), true)
})

test('an opportunity name resolves through Salesforce SOQL', async () => {
  resetSalesforceTokenCache()
  const fetchImpl = async (url) => {
    if (String(url).includes('/services/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          access_token: 'access-1',
          instance_url: 'https://pbmp-demo.my.salesforce.com',
        }),
      }
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        records: [{ Id: '006YYYYYYYYYYYYYYY', Name: 'United Oil Office Portable Generators', StageName: 'Negotiation/Review' }],
      }),
    }
  }
  const resolved = await resolveSalesforceOpportunityCommand(
    readWhatsAppSalesforceCoach('Analyze opportunity United Oil Office Portable Generators'),
    readyEnv,
    fetchImpl,
  )
  assert.equal(resolved.ok, true)
  assert.equal(resolved.command.recordId, '006YYYYYYYYYYYYYYY')
})

test('an opportunity id is sent to the Salesforce agent', async () => {
  resetSalesforceTokenCache()
  let messageText = ''
  const fetchImpl = async (url, options = {}) => {
    if (String(url).includes('/services/oauth2/token')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          access_token: 'access-1',
          instance_url: 'https://pbmp-demo.my.salesforce.com',
        }),
      }
    }
    if (String(url).includes('/sessions') && options.method === 'POST' && !String(url).includes('/messages')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ sessionId: 'session-2' }),
      }
    }
    if (String(url).includes('/messages')) {
      messageText = JSON.parse(options.body).message.text
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ messages: [{ message: 'Opportunity looks healthy.' }] }),
      }
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({}) }
  }
  const result = await triggerSalesforceSalesCoach(
    readWhatsAppSalesforceCoach('Analyze opportunity 006ZZZZZZZZZZZZZZZ'),
    readyEnv,
    fetchImpl,
  )
  assert.equal(result.ok, true)
  assert.equal(messageText.includes('006ZZZZZZZZZZZZZZZ'), true)
})

test('WhatsApp opportunity replies drop markdown tables and hashes', () => {
  const formatted = formatWhatsAppOpportunityReply([
    '# Opportunity Analysis',
    '| **Field** | **Value** |',
    '| :--- | :--- |',
    '| **Opportunity Name** | GenePoint Standby Generator |',
    '**Next action: confirm budget**',
  ].join('\n'))
  assert.equal(formatted.includes('#'), false)
  assert.equal(formatted.includes('|'), false)
  assert.equal(formatted.includes('Opportunity Name: GenePoint Standby Generator'), true)
  assert.equal(formatted.includes('*Next action: confirm budget*'), true)
})

test('sales coach allowlist stays open until senders are set', () => {
  assert.equal(whatsAppSalesforceCoachAllowed('919800000000', {}), true)
  assert.equal(whatsAppSalesforceCoachAllowed('919800000000', {
    WHATSAPP_SALESFORCE_COACH_SENDERS: '919800000000, 9370481881',
  }), true)
  assert.equal(whatsAppSalesforceCoachAllowed('919811111111', {
    WHATSAPP_SALESFORCE_COACH_SENDERS: '919800000000',
  }), false)
})
