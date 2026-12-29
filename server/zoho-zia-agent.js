/** Zoho Zia Deal Analyzer. WhatsApp asks PBMP, and PBMP triggers the deployed Zoho agent. */

import {
  dealIdsInRange,
  dealScanRange,
  findDealById,
  findDealInMemory,
  loadDealDirectory,
  parseDealNameFromReply,
  saveDealDirectoryRow,
  seedKnownDeals,
} from './zoho-deal-directory.js'

const TOKEN_SKEW_MS = 60 * 1000

let cachedToken = { value: '', expiresAt: 0 }
let directoryReady = null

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

export function zohoZiaConfig(env = process.env) {
  const accountsUrl = envFirst(env, ['ZOHO_ACCOUNTS_URL']) || 'https://accounts.zoho.in'
  const agentId = envFirst(env, ['ZOHO_ZIA_AGENT_ID'])
  const queryUrl = envFirst(env, ['ZOHO_ZIA_QUERY_URL'])
    || (agentId ? `https://agents.zoho.in/ziaagents/api/v1/agents/${agentId}/trigger` : '')
  return {
    accountsUrl: accountsUrl.replace(/\/$/, ''),
    queryUrl,
    clientId: envFirst(env, ['ZOHO_CLIENT_ID']),
    clientSecret: envFirst(env, ['ZOHO_CLIENT_SECRET']),
    refreshToken: envFirst(env, ['ZOHO_REFRESH_TOKEN']),
    orgId: envFirst(env, ['ZOHO_ZIA_ORG_ID']),
    agentId,
    versionId: envFirst(env, ['ZOHO_ZIA_AGENT_VERSION_ID']),
    sessionId: envFirst(env, ['ZOHO_ZIA_AGENT_SESSION_ID']),
    agentName: envFirst(env, ['ZOHO_ZIA_AGENT_NAME']) || 'Deal Analyzer Agent',
    crmApiBase: (envFirst(env, ['ZOHO_CRM_API_BASE']) || 'https://www.zohoapis.in').replace(/\/$/, ''),
  }
}

export function zohoZiaReady(env = process.env) {
  const config = zohoZiaConfig(env)
  const missing = [
    ['ZOHO_CLIENT_ID', config.clientId],
    ['ZOHO_CLIENT_SECRET', config.clientSecret],
    ['ZOHO_REFRESH_TOKEN', config.refreshToken],
    ['ZOHO_ZIA_ORG_ID', config.orgId],
    ['ZOHO_ZIA_QUERY_URL', config.queryUrl],
  ].filter(([, value]) => !value).map(([name]) => name)
  return {
    ready: missing.length === 0,
    missing,
    agentName: config.agentName,
  }
}

export function zohoDealAnalyzerUsage() {
  return [
    'Zoho Deal Analyzer is ready.',
    'Send one of these on this WhatsApp number:',
    'Zoho deal analyzer',
    'Analyze deal Benton',
    'Analyze deal King',
    'Analyze deal 1499248000000550192',
  ].join('\n')
}

export function normalizeZohoDealAnalyzerText(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[?!.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function compactDealSubject(subject) {
  const raw = String(subject || '').trim()
  const digits = raw.replace(/\D/g, '')
  if (digits.length >= 10 && /^[\d\s-]+$/.test(raw)) return digits
  return raw
}

export function readWhatsAppZohoDealAnalyzer(text) {
  const raw = normalizeZohoDealAnalyzerText(text)
  if (!raw) return null
  const match = raw.match(/^(?:please\s+)?(?:zoho\s+)?(?:deal\s+analyzer|analyze\s+(?:the\s+)?deal|analyse\s+(?:the\s+)?deal)(?:\s+(.+))?$/i)
  if (!match) return null
  const subject = compactDealSubject(match[1] || '')
  if (!subject || /^(help|status|usage)[.!]?$/i.test(subject)) {
    return { action: 'usage', query: '', recordId: '', subject: '' }
  }
  const recordId = /^\d{10,}$/.test(subject) ? subject : ''
  const query = recordId
    ? `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal id: ${recordId}`
    : `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal: ${subject}`
  return { action: 'analyze', query, recordId, subject }
}

function systemArgsFor(recordId) {
  if (!recordId) return {}
  return {
    getDealById: { record_id: recordId },
    getEmailsForDeal: { record_id: recordId },
  }
}

async function readJson(response) {
  const text = await response.text()
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return { raw: text.slice(0, 300) }
  }
}

export async function zohoAccessToken(env = process.env, fetchImpl = fetch, now = Date.now()) {
  if (cachedToken.value && cachedToken.expiresAt - TOKEN_SKEW_MS > now) return cachedToken.value
  const config = zohoZiaConfig(env)
  const body = new URLSearchParams({
    refresh_token: config.refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: 'refresh_token',
  })
  const response = await fetchImpl(`${config.accountsUrl}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const payload = await readJson(response)
  const token = String(payload.access_token || '').trim()
  if (!response.ok || !token) {
    throw new Error(payload.error || payload.message || 'Zoho access token could not be created.')
  }
  const expiresIn = Number(payload.expires_in || 3600)
  cachedToken = {
    value: token,
    expiresAt: now + Math.max(60, expiresIn) * 1000,
  }
  return token
}

export function resetZohoTokenCache() {
  cachedToken = { value: '', expiresAt: 0 }
}

function agentReply(payload) {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload
  return String(
    data?.response
    || data?.message
    || data?.output
    || payload?.response
    || '',
  ).trim()
}

function zohoErrorText(payload, status) {
  const error = payload?.error
  if (typeof error === 'string' && error.trim()) return error.trim()
  if (error && typeof error === 'object') {
    return String(error.reason || error.description || error.message || error.code || '').trim()
  }
  return String(payload?.message || payload?.reason || `HTTP ${status}`).trim()
}

export function formatWhatsAppDealReply(reply) {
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

export function whatsAppDealAnalyzerWaitText() {
  return 'Deal analysis is running. Please wait a few seconds.'
}

export function normalizeWhatsAppSender(sender) {
  const digits = String(sender || '').replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function whatsAppDealAnalyzerSenders(env = process.env) {
  return String(env.WHATSAPP_DEAL_ANALYZER_SENDERS || '')
    .split(/[,\s]+/)
    .map((item) => normalizeWhatsAppSender(item))
    .filter(Boolean)
}

export function whatsAppDealAnalyzerAllowed(sender, env = process.env) {
  const allowed = whatsAppDealAnalyzerSenders(env)
  if (!allowed.length) return true
  return allowed.includes(normalizeWhatsAppSender(sender))
}

export function whatsAppDealAnalyzerDeniedText() {
  return 'This WhatsApp number is not allowed to run Zoho Deal Analyzer.'
}

async function callZohoAgent(query, recordId, env, fetchImpl) {
  const config = zohoZiaConfig(env)
  const token = await zohoAccessToken(env, fetchImpl)
  const headers = {
    Authorization: `Zoho-oauthtoken ${token}`,
    'Content-Type': 'application/json',
    'X-ZIAAGENTS-ORG': config.orgId,
  }
  if (config.sessionId) headers['X-ZIAAGENTS-AGENT-SESSION-ID'] = config.sessionId
  const response = await fetchImpl(config.queryUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      query,
      systemArgs: systemArgsFor(recordId),
    }),
  })
  const payload = await readJson(response)
  return {
    ok: response.ok,
    status: response.status,
    payload,
    reply: agentReply(payload),
  }
}

async function searchCrmDealByName(subject, env, fetchImpl) {
  const config = zohoZiaConfig(env)
  try {
    const token = await zohoAccessToken(env, fetchImpl)
    const criteria = encodeURIComponent(`(Deal_Name:equals:${subject})`)
    const response = await fetchImpl(`${config.crmApiBase}/crm/v6/Deals/search?criteria=${criteria}`, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    })
    const payload = await readJson(response)
    const rows = Array.isArray(payload?.data) ? payload.data : []
    return rows
      .map((row) => ({
        recordId: String(row.id || '').replace(/\D/g, ''),
        dealName: String(row.Deal_Name || row.deal_name || '').trim(),
      }))
      .filter((row) => row.recordId && row.dealName)
  } catch {
    return []
  }
}

async function readDealNameById(recordId, env, fetchImpl) {
  const result = await callZohoAgent(
    `Return only the Deal Name for this Zoho CRM deal id: ${recordId}. If the deal does not exist, say NOT_FOUND.`,
    recordId,
    env,
    fetchImpl,
  )
  return parseDealNameFromReply(result.reply, recordId)
}

async function scanDealsForName(subject, env, fetchImpl, pool) {
  const range = dealScanRange(env)
  const ids = dealIdsInRange(range.start, range.end)
  const found = []
  for (let i = 0; i < ids.length; i += 4) {
    const batch = ids.slice(i, i + 4)
    const rows = await Promise.all(batch.map(async (recordId) => {
      const known = findDealById(recordId)
      if (known) return known
      try {
        const dealName = await readDealNameById(recordId, env, fetchImpl)
        if (!dealName) return null
        return saveDealDirectoryRow(pool, recordId, dealName)
      } catch {
        return null
      }
    }))
    found.push(...rows.filter(Boolean))
    if (findDealInMemory(subject).match) break
  }
  return findDealInMemory(subject).match
}

export async function resolveZohoDealCommand(command, env = process.env, fetchImpl = fetch, pool = null) {
  if (!command || command.action !== 'analyze') return { ok: true, command }
  if (command.recordId) {
    return {
      ok: true,
      command: {
        ...command,
        query: `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal id: ${command.recordId}`,
      },
    }
  }
  if (!directoryReady) {
    directoryReady = loadDealDirectory(pool).catch(() => {
      seedKnownDeals()
      return []
    })
  }
  await directoryReady
  let found = findDealInMemory(command.subject)
  if (!found.match) {
    const crmMatches = await searchCrmDealByName(command.subject, env, fetchImpl)
    for (const row of crmMatches) await saveDealDirectoryRow(pool, row.recordId, row.dealName)
    found = findDealInMemory(command.subject)
    if (!found.match && crmMatches.length > 1) found = { match: null, matches: crmMatches }
  }
  if (!found.match && found.matches.length === 0) {
    await scanDealsForName(command.subject, env, fetchImpl, pool)
    found = findDealInMemory(command.subject)
  }
  if (found.matches.length > 1 && !found.match) {
    return {
      ok: false,
      response: [
        `More than one deal matches "${command.subject}".`,
        'Send Analyze deal followed by the Deal ID:',
        ...found.matches.slice(0, 8).map((row) => `${row.dealName}: ${row.recordId}`),
      ].join('\n'),
    }
  }
  if (!found.match) {
    return {
      ok: false,
      response: [
        `I could not find a Zoho CRM deal named "${command.subject}".`,
        'Open the deal in Zoho CRM and send Analyze deal followed by the Deal ID from the page URL.',
        zohoDealAnalyzerUsage(),
      ].join('\n'),
    }
  }
  return {
    ok: true,
    command: {
      ...command,
      recordId: found.match.recordId,
      subject: found.match.dealName,
      query: `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal id: ${found.match.recordId}`,
    },
  }
}

export async function triggerZohoDealAnalyzer(command, env = process.env, fetchImpl = fetch, pool = null) {
  const ready = zohoZiaReady(env)
  if (!ready.ready) {
    return {
      ok: false,
      response: [
        'Zoho Deal Analyzer is not connected yet.',
        'Log into Zoho, hire and deploy Deal Analyzer Agent, then set the Zoho keys on the PBMP server.',
        zohoDealAnalyzerUsage(),
      ].join('\n'),
    }
  }
  if (!command || command.action === 'usage') {
    return { ok: true, response: zohoDealAnalyzerUsage() }
  }
  try {
    const resolved = await resolveZohoDealCommand(command, env, fetchImpl, pool)
    if (!resolved.ok) return resolved
    const result = await callZohoAgent(resolved.command.query, resolved.command.recordId, env, fetchImpl)
    if (!result.ok || !result.reply) {
      return {
        ok: false,
        response: `Zoho Deal Analyzer did not return an analysis. ${zohoErrorText(result.payload, result.status)}`.trim(),
      }
    }
    const dealName = parseDealNameFromReply(result.reply, resolved.command.recordId) || resolved.command.subject
    if (resolved.command.recordId && dealName) {
      await saveDealDirectoryRow(pool, resolved.command.recordId, dealName)
    }
    return { ok: true, response: formatWhatsAppDealReply(result.reply), recordId: resolved.command.recordId, dealName }
  } catch (error) {
    return {
      ok: false,
      response: `Zoho Deal Analyzer could not be triggered. ${error?.message || error}`,
    }
  }
}

export async function runWhatsAppZohoDealAnalyzer(text, env = process.env, fetchImpl = fetch, pool = null) {
  const command = readWhatsAppZohoDealAnalyzer(text)
  if (!command) return null
  const result = await triggerZohoDealAnalyzer(command, env, fetchImpl, pool)
  return result.response
}

export async function analyzeZohoDealSubject(subject, env = process.env, fetchImpl = fetch, pool = null) {
  const text = /^\d{10,}$/.test(String(subject || '').trim())
    ? `Analyze deal ${String(subject).trim()}`
    : `Analyze deal ${String(subject || '').trim()}`
  return triggerZohoDealAnalyzer(readWhatsAppZohoDealAnalyzer(text), env, fetchImpl, pool)
}
