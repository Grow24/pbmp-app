/** Zoho Zia Deal Analyzer. WhatsApp asks PBMP, and PBMP triggers the deployed Zoho agent. */

const TOKEN_SKEW_MS = 60 * 1000

let cachedToken = { value: '', expiresAt: 0 }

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
    'Zoho deal analyzer King',
    'Analyze deal King',
    'Deal analyzer 4876271000000527001',
  ].join('\n')
}

export function readWhatsAppZohoDealAnalyzer(text) {
  const raw = String(text || '').trim().replace(/\s+/g, ' ')
  if (!raw) return null
  const match = raw.match(/^(?:zoho\s+)?(?:deal\s+analyzer|analyze\s+deal|analyse\s+deal)(?:\s+(.+))?$/i)
  if (!match) return null
  const subject = String(match[1] || '').trim()
  if (!subject || /^(help|status|usage)[.!]?$/i.test(subject)) {
    return { action: 'usage', query: '', recordId: '' }
  }
  const recordId = /^\d{10,}$/.test(subject) ? subject : ''
  const query = recordId
    ? `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal id: ${recordId}`
    : `Analyze this Zoho CRM deal and return win probability, next best action, and follow-up suggestions. Deal: ${subject}`
  return { action: 'analyze', query, recordId, subject }
}

function systemArgsFor(command) {
  if (!command?.recordId) return {}
  return {
    getDealById: { record_id: command.recordId },
    getEmailsForDeal: { record_id: command.recordId },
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

export async function triggerZohoDealAnalyzer(command, env = process.env, fetchImpl = fetch) {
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
  const config = zohoZiaConfig(env)
  try {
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
        query: command.query,
        systemArgs: systemArgsFor(command),
      }),
    })
    const payload = await readJson(response)
    const reply = agentReply(payload)
    if (!response.ok || !reply) {
      return {
        ok: false,
        response: `Zoho Deal Analyzer did not return an analysis. ${zohoErrorText(payload, response.status)}`.trim(),
      }
    }
    return { ok: true, response: reply.slice(0, 3500) }
  } catch (error) {
    return {
      ok: false,
      response: `Zoho Deal Analyzer could not be triggered. ${error?.message || error}`,
    }
  }
}

export async function runWhatsAppZohoDealAnalyzer(text, env = process.env, fetchImpl = fetch) {
  const command = readWhatsAppZohoDealAnalyzer(text)
  if (!command) return null
  const result = await triggerZohoDealAnalyzer(command, env, fetchImpl)
  return result.response
}
