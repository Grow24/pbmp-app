/** Salesforce Agentforce Opportunity Analyzer. WhatsApp asks PBMP, and PBMP triggers the activated Salesforce agent. */

import { randomUUID } from 'node:crypto'

const TOKEN_SKEW_MS = 60 * 1000
const DEFAULT_AGENT_NAME = 'PBMP Opportunity Analyzer'
const DEFAULT_API_BASE = 'https://api.salesforce.com'
const DEFAULT_API_VERSION = 'v62.0'
const OPPORTUNITY_ID = /^006[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/

let cachedToken = { value: '', expiresAt: 0, instanceUrl: '' }

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

function stripDomain(value) {
  return String(value || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
}

export function salesforceAgentConfig(env = process.env) {
  const myDomain = stripDomain(envFirst(env, ['SALESFORCE_MY_DOMAIN', 'SALESFORCE_LOGIN_URL']))
  const apiBase = (envFirst(env, ['SALESFORCE_AGENT_API_BASE']) || DEFAULT_API_BASE).replace(/\/$/, '')
  return {
    myDomain,
    loginUrl: myDomain ? `https://${myDomain}` : '',
    clientId: envFirst(env, ['SALESFORCE_CLIENT_ID', 'SALESFORCE_CONSUMER_KEY']),
    clientSecret: envFirst(env, ['SALESFORCE_CLIENT_SECRET', 'SALESFORCE_CONSUMER_SECRET']),
    agentId: envFirst(env, ['SALESFORCE_AGENT_ID']),
    agentName: envFirst(env, ['SALESFORCE_AGENT_NAME']) || DEFAULT_AGENT_NAME,
    apiBase,
    apiVersion: envFirst(env, ['SALESFORCE_API_VERSION']) || DEFAULT_API_VERSION,
  }
}

export function salesforceAgentReady(env = process.env) {
  const config = salesforceAgentConfig(env)
  const missing = [
    ['SALESFORCE_MY_DOMAIN', config.myDomain],
    ['SALESFORCE_CLIENT_ID', config.clientId],
    ['SALESFORCE_CLIENT_SECRET', config.clientSecret],
    ['SALESFORCE_AGENT_ID', config.agentId],
  ].filter(([, value]) => !value).map(([name]) => name)
  return {
    ready: missing.length === 0,
    missing,
    agentName: config.agentName,
  }
}

export function salesforceSalesCoachUsage({ ready = true } = {}) {
  return [
    ready ? 'Salesforce Opportunity Analyzer is ready.' : 'After Salesforce is connected, send one of these:',
    ready ? 'Send one of these on this WhatsApp number:' : '',
    'Salesforce opportunity analyzer',
    'Salesforce sales coach',
    'Analyze opportunity United Oil Office Portable Generators',
    'Analyze opportunity GenePoint Standby Generator',
    'Analyze opportunity 006XXXXXXXXXXXXXXX',
  ].filter(Boolean).join('\n')
}

export function normalizeSalesforceCoachText(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[?!.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function compactOpportunitySubject(subject) {
  return String(subject || '').trim()
}

export function readWhatsAppSalesforceCoach(text) {
  const raw = normalizeSalesforceCoachText(text)
  if (!raw) return null
  const match = raw.match(/^(?:please\s+)?(?:salesforce\s+)?(?:sales\s+coach|opportunity\s+analyzer|analyze\s+(?:the\s+)?opportunity|analyse\s+(?:the\s+)?opportunity)(?:\s+(.+))?$/i)
  if (!match) return null
  const subject = compactOpportunitySubject(match[1] || '')
  if (!subject || /^(help|status|usage)[.!]?$/i.test(subject)) {
    return { action: 'usage', query: '', recordId: '', subject: '' }
  }
  const recordId = OPPORTUNITY_ID.test(subject) ? subject : ''
  const query = recordId
    ? `Analyze Salesforce Opportunity ID ${recordId}. Use Get Record Details with this Opportunity ID. Return stage, amount, risk, next best action, and coaching notes. Do not ask for the Opportunity ID again.`
    : `Analyze this Salesforce opportunity and return stage, amount, risk, next best action, and coaching notes. Opportunity: ${subject}`
  return { action: 'analyze', query, recordId, subject }
}

async function readJson(response) {
  const text = await response.text()
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return { raw: text.slice(0, 300) }
  }
}

function salesforceErrorText(payload, status) {
  if (Array.isArray(payload) && payload[0]) {
    return String(payload[0].message || payload[0].errorCode || '').trim()
  }
  const error = payload?.error
  if (typeof error === 'string' && error.trim()) return error.trim()
  if (error && typeof error === 'object') {
    return String(error.message || error.error_description || error.error || '').trim()
  }
  return String(payload?.error_description || payload?.message || payload?.raw || `HTTP ${status}`).trim()
}

export async function salesforceAccessToken(env = process.env, fetchImpl = fetch, now = Date.now()) {
  if (cachedToken.value && cachedToken.expiresAt - TOKEN_SKEW_MS > now) {
    return { token: cachedToken.value, instanceUrl: cachedToken.instanceUrl }
  }
  const config = salesforceAgentConfig(env)
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId,
    client_secret: config.clientSecret,
  })
  const response = await fetchImpl(`${config.loginUrl}/services/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const payload = await readJson(response)
  const token = String(payload.access_token || '').trim()
  if (!response.ok || !token) {
    throw new Error(salesforceErrorText(payload, response.status) || 'Salesforce access token could not be created.')
  }
  const expiresIn = Number(payload.expires_in || 3600)
  cachedToken = {
    value: token,
    instanceUrl: String(payload.instance_url || config.loginUrl).replace(/\/$/, ''),
    expiresAt: now + Math.max(60, expiresIn) * 1000,
  }
  return { token: cachedToken.value, instanceUrl: cachedToken.instanceUrl }
}

export function resetSalesforceTokenCache() {
  cachedToken = { value: '', expiresAt: 0, instanceUrl: '' }
}

function agentMessages(payload) {
  const rows = Array.isArray(payload?.messages) ? payload.messages : []
  return rows
    .map((row) => String(row?.message || row?.text || '').trim())
    .filter(Boolean)
}

export function formatWhatsAppOpportunityReply(reply) {
  let text = String(reply || '').replace(/\r/g, '')
  text = text.replace(/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, '')
  text = text.replace(/^\s*\|(.+)\|\s*$/gm, (_, row) => {
    const cells = row.split('|').map((cell) => cell.replace(/\*\*/g, '').trim()).filter(Boolean)
    if (cells.length >= 2 && /^field$/i.test(cells[0]) && /^value$/i.test(cells[1])) return ''
    if (cells.length >= 2) return `${cells[0]}: ${cells.slice(1).join(' / ')}`
    return cells.join(' ')
  })
  text = text.replace(/^#{1,6}\s*/gm, '')
  text = text.replace(/\*\*(.+?)\*\*/g, '*$1*')
  text = text.replace(/__(.+?)__/g, '*$1*')
  text = text.replace(/`+/g, '')
  text = text.replace(/^\s*[-*]\s+/gm, '• ')
  text = text.replace(/\n{3,}/g, '\n\n').trim()
  return text.slice(0, 3500)
}

export function whatsAppSalesforceCoachWaitText() {
  return 'Salesforce Opportunity Analyzer is reading the opportunity. Please wait a few seconds.'
}

export function normalizeWhatsAppSender(sender) {
  const digits = String(sender || '').replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function whatsAppSalesforceCoachSenders(env = process.env) {
  return String(env.WHATSAPP_SALESFORCE_COACH_SENDERS || '')
    .split(/[,\s]+/)
    .map((item) => normalizeWhatsAppSender(item))
    .filter(Boolean)
}

export function whatsAppSalesforceCoachAllowed(sender, env = process.env) {
  const allowed = whatsAppSalesforceCoachSenders(env)
  if (!allowed.length) return true
  return allowed.includes(normalizeWhatsAppSender(sender))
}

export function whatsAppSalesforceCoachDeniedText() {
  return 'This WhatsApp number is not allowed to run Salesforce Opportunity Analyzer.'
}

function soqlEscape(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

async function queryOpportunities(soql, env, fetchImpl) {
  const config = salesforceAgentConfig(env)
  const { token, instanceUrl } = await salesforceAccessToken(env, fetchImpl)
  const url = `${instanceUrl}/services/data/${config.apiVersion}/query?q=${encodeURIComponent(soql)}`
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const payload = await readJson(response)
  if (!response.ok) return []
  const rows = Array.isArray(payload?.records) ? payload.records : []
  return rows
    .map((row) => ({
      recordId: String(row.Id || '').trim(),
      opportunityName: String(row.Name || '').trim(),
      stageName: String(row.StageName || '').trim(),
    }))
    .filter((row) => row.recordId && row.opportunityName)
}

export async function searchSalesforceOpportunity(subject, env = process.env, fetchImpl = fetch) {
  const name = String(subject || '').trim()
  if (!name) return []
  try {
    const exact = await queryOpportunities(
      `SELECT Id, Name, StageName FROM Opportunity WHERE Name = '${soqlEscape(name)}' LIMIT 8`,
      env,
      fetchImpl,
    )
    if (exact.length) return exact
    return queryOpportunities(
      `SELECT Id, Name, StageName FROM Opportunity WHERE Name LIKE '%${soqlEscape(name)}%' LIMIT 8`,
      env,
      fetchImpl,
    )
  } catch {
    return []
  }
}

async function startSalesforceSession(env, fetchImpl) {
  const config = salesforceAgentConfig(env)
  const { token } = await salesforceAccessToken(env, fetchImpl)
  const response = await fetchImpl(`${config.apiBase}/einstein/ai-agent/v1/agents/${config.agentId}/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      externalSessionKey: randomUUID(),
      instanceConfig: { endpoint: config.loginUrl },
      streamingCapabilities: { chunkTypes: ['Text'] },
      bypassUser: true,
    }),
  })
  const payload = await readJson(response)
  const sessionId = String(payload?.sessionId || '').trim()
  if (!response.ok || !sessionId) {
    throw new Error(salesforceErrorText(payload, response.status) || 'Salesforce agent session could not start.')
  }
  return { token, sessionId }
}

async function sendSalesforceMessage(sessionId, token, text, env, fetchImpl) {
  const config = salesforceAgentConfig(env)
  const response = await fetchImpl(`${config.apiBase}/einstein/ai-agent/v1/sessions/${sessionId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        sequenceId: 1,
        type: 'Text',
        text,
      },
    }),
  })
  const payload = await readJson(response)
  const reply = agentMessages(payload).join('\n\n').trim()
  return {
    ok: response.ok && Boolean(reply),
    status: response.status,
    payload,
    reply,
  }
}

async function endSalesforceSession(sessionId, token, env, fetchImpl) {
  if (!sessionId || !token) return
  const config = salesforceAgentConfig(env)
  try {
    await fetchImpl(`${config.apiBase}/einstein/ai-agent/v1/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-session-end-reason': 'UserRequest',
      },
    })
  } catch {
    // Ending the session is best-effort after the reply is already in hand.
  }
}

async function callSalesforceAgent(query, env, fetchImpl) {
  const session = await startSalesforceSession(env, fetchImpl)
  try {
    return await sendSalesforceMessage(session.sessionId, session.token, query, env, fetchImpl)
  } finally {
    await endSalesforceSession(session.sessionId, session.token, env, fetchImpl)
  }
}

export async function resolveSalesforceOpportunityCommand(command, env = process.env, fetchImpl = fetch) {
  if (!command || command.action !== 'analyze') return { ok: true, command }
  if (command.recordId) {
    return {
      ok: true,
      command: {
        ...command,
        query: `Analyze Salesforce Opportunity ID ${command.recordId}. Use Get Record Details with this Opportunity ID. Return stage, amount, risk, next best action, and coaching notes. Do not ask for the Opportunity ID again.`,
      },
    }
  }
  const matches = await searchSalesforceOpportunity(command.subject, env, fetchImpl)
  const exact = matches.filter((row) => row.opportunityName.toLowerCase() === command.subject.toLowerCase())
  const chosen = exact.length === 1 ? exact : matches
  if (chosen.length > 1) {
    return {
      ok: false,
      response: [
        `More than one opportunity matches "${command.subject}".`,
        'Send Analyze opportunity followed by the Opportunity ID:',
        ...chosen.slice(0, 8).map((row) => `${row.opportunityName}: ${row.recordId}`),
      ].join('\n'),
    }
  }
  if (chosen.length === 1) {
    return {
      ok: true,
      command: {
        ...command,
        recordId: chosen[0].recordId,
        subject: chosen[0].opportunityName,
        query: `Analyze Salesforce Opportunity ID ${chosen[0].recordId}. Opportunity name: ${chosen[0].opportunityName}. Use Get Record Details with this Opportunity ID. Return stage, amount, risk, next best action, and coaching notes. Do not ask for the Opportunity ID again.`,
      },
    }
  }
  return {
    ok: true,
    command: {
      ...command,
      query: `Analyze this Salesforce opportunity and return stage, amount, risk, next best action, and coaching notes. Opportunity: ${command.subject}`,
    },
  }
}

export async function triggerSalesforceSalesCoach(command, env = process.env, fetchImpl = fetch) {
  const ready = salesforceAgentReady(env)
  if (!ready.ready) {
    return {
      ok: false,
      response: [
        'Salesforce Opportunity Analyzer is not connected yet.',
        'Activate PBMP Opportunity Analyzer in Salesforce, then set the Salesforce keys on the PBMP server.',
        salesforceSalesCoachUsage({ ready: false }),
      ].join('\n'),
    }
  }
  if (!command || command.action === 'usage') {
    return { ok: true, response: salesforceSalesCoachUsage() }
  }
  try {
    const resolved = await resolveSalesforceOpportunityCommand(command, env, fetchImpl)
    if (!resolved.ok) return resolved
    const result = await callSalesforceAgent(resolved.command.query, env, fetchImpl)
    if (!result.ok || !result.reply) {
      return {
        ok: false,
        response: `Salesforce Opportunity Analyzer did not return an analysis. ${salesforceErrorText(result.payload, result.status)}`.trim(),
      }
    }
    return {
      ok: true,
      response: formatWhatsAppOpportunityReply(result.reply),
      recordId: resolved.command.recordId || '',
      opportunityName: resolved.command.subject || '',
    }
  } catch (error) {
    return {
      ok: false,
      response: `Salesforce Opportunity Analyzer could not be triggered. ${error?.message || error}`,
    }
  }
}

export async function runWhatsAppSalesforceCoach(text, env = process.env, fetchImpl = fetch) {
  const command = readWhatsAppSalesforceCoach(text)
  if (!command) return null
  const result = await triggerSalesforceSalesCoach(command, env, fetchImpl)
  return result.response
}

export async function analyzeSalesforceOpportunitySubject(subject, env = process.env, fetchImpl = fetch) {
  const value = String(subject || '').trim()
  const text = OPPORTUNITY_ID.test(value)
    ? `Analyze opportunity ${value}`
    : `Analyze opportunity ${value}`
  return triggerSalesforceSalesCoach(readWhatsAppSalesforceCoach(text), env, fetchImpl)
}
