import { choiceFromFlowReply } from './whatsapp-flow.js'
import { mediaFromMessage } from './whatsapp-media.js'

const seenMessages = new Map()
const SEEN_LIMIT = 500
const SEEN_MS = 10 * 60 * 1000

export function readWhatsAppTexts(body) {
  const direct = String(body?.message || body?.text || '').trim()
  if (direct) {
    return [{
      from: String(body?.from || body?.user_id || 'whatsapp'),
      text: direct,
      choice: String(body?.choice || ''),
      kind: 'text',
      id: String(body?.id || ''),
    }]
  }
  const found = []
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const msg of change?.value?.messages || []) {
        const text = messageText(msg)
        const choice = messageChoice(msg)
        const kind = String(msg?.type || 'text')
        if (text || choice || kind === 'location' || MEDIA_KINDS.has(kind)) {
          const row = {
            from: whatsAppRecipient(msg, change?.value?.contacts),
            text: text || (kind === 'location' ? 'Shared location' : ''),
            choice,
            kind,
            id: String(msg.id || ''),
          }
          const media = mediaFromMessage(msg)
          if (media) row.media = media
          if (kind === 'audio' || kind === 'video') {
            // Speech or a caption can turn this into a question after download.
            row.unsupported = false
          } else if (MEDIA_KINDS.has(kind) && !text && !choice) {
            row.unsupported = true
          }
          if (msg?.type === 'location') {
            row.location = {
              latitude: msg.location?.latitude,
              longitude: msg.location?.longitude,
              name: msg.location?.name || '',
              address: msg.location?.address || '',
            }
          }
          found.push(row)
        }
      }
    }
  }
  return found
}

const MEDIA_KINDS = new Set(['image', 'document', 'audio', 'video', 'sticker', 'contacts', 'unsupported'])

function messageText(msg) {
  return String(
    msg?.text?.body
    || msg?.button?.text
    || msg?.interactive?.button_reply?.title
    || msg?.interactive?.list_reply?.title
    || msg?.interactive?.nfm_reply?.body
    || msg?.image?.caption
    || msg?.document?.caption
    || msg?.video?.caption
    || '',
  ).trim()
}

export function isUnsupportedWhatsAppKind(kind) {
  return MEDIA_KINDS.has(String(kind || ''))
}

function messageChoice(msg) {
  const flowChoice = choiceFromFlowReply(msg?.interactive?.nfm_reply?.response_json)
  return String(
    msg?.interactive?.button_reply?.id
    || msg?.interactive?.list_reply?.id
    || msg?.button?.payload
    || flowChoice
    || '',
  ).trim()
}

function phoneDigits(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? digits : ''
}

/** Prefer the WhatsApp phone id. A business-scoped id is only a fallback. */
export function whatsAppRecipient(msg, contacts = []) {
  const fromPhone = phoneDigits(msg?.from)
  if (fromPhone) return fromPhone
  for (const contact of contacts || []) {
    const waId = phoneDigits(contact?.wa_id)
    if (waId) return waId
  }
  const scoped = String(msg?.from_user_id || msg?.from || '').trim()
  return scoped || 'whatsapp'
}

export function readWhatsAppStatuses(body) {
  const found = []
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const status of change?.value?.statuses || []) {
        const id = String(status?.id || '').trim()
        if (!id) continue
        const error = status?.errors?.[0] || {}
        found.push({
          id,
          status: String(status?.status || '').trim(),
          errorCode: error.code == null ? null : Number(error.code) || null,
        })
      }
    }
  }
  return found
}

export function isWhatsAppStatusOnly(body) {
  if (String(body?.message || body?.text || '').trim()) return false
  let messages = 0
  let statuses = 0
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      messages += (change?.value?.messages || []).length
      statuses += (change?.value?.statuses || []).length
    }
  }
  return messages === 0 && statuses > 0
}

export function alreadyHandledWhatsAppMessage(id, now = Date.now()) {
  const key = String(id || '').trim()
  if (!key) return false
  const at = seenMessages.get(key)
  if (!at) return false
  if (now - at > SEEN_MS) {
    seenMessages.delete(key)
    return false
  }
  return true
}

export function rememberWhatsAppMessage(id, now = Date.now()) {
  const key = String(id || '').trim()
  if (!key) return
  seenMessages.set(key, now)
  while (seenMessages.size > SEEN_LIMIT) {
    const oldest = seenMessages.keys().next().value
    seenMessages.delete(oldest)
  }
}

/**
 * Atomically mark a Meta wamid as in-flight/handled.
 * Call this BEFORE slow Graph sends so Meta retries during processing
 * do not deliver a second menu/reply.
 * @returns {boolean} true if this process should handle the message
 */
export function claimWhatsAppMessage(id, now = Date.now()) {
  const key = String(id || '').trim()
  if (!key) return true
  const at = seenMessages.get(key)
  if (at && now - at <= SEEN_MS) return false
  rememberWhatsAppMessage(key, now)
  return true
}

export function sanitizeWhatsAppToken(value) {
  let text = String(value || '').replace(/^\uFEFF/, '').trim()
  if (
    (text.startsWith('"') && text.endsWith('"'))
    || (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim()
  }
  if (/^bearer\s+/i.test(text)) text = text.replace(/^bearer\s+/i, '').trim()
  return text.replace(/[\r\n\t]/g, '')
}

export function sanitizeWhatsAppPhoneNumberId(value) {
  return String(value || '').replace(/\D/g, '')
}

export function sanitizeWhatsAppVerifyToken(value) {
  return String(value || '').replace(/^\uFEFF/, '').trim()
}

export function whatsAppAccessToken(env = process.env) {
  return sanitizeWhatsAppToken(env.WHATSAPP_TOKEN)
}

export function whatsAppPhoneNumberId(env = process.env) {
  return sanitizeWhatsAppPhoneNumberId(env.WHATSAPP_PHONE_NUMBER_ID)
}

export function whatsAppGraphVersion(env = process.env) {
  const version = String(env.WHATSAPP_GRAPH_VERSION || 'v23.0').trim()
  return /^v\d+\.\d+$/.test(version) ? version : 'v23.0'
}

export function whatsAppGraphUrl(path, env = process.env) {
  const suffix = String(path || '').replace(/^\/+/, '')
  return `https://graph.facebook.com/${whatsAppGraphVersion(env)}/${suffix}`
}

export function whatsAppReady(env = process.env) {
  const present = {
    WHATSAPP_VERIFY_TOKEN: Boolean(sanitizeWhatsAppVerifyToken(env.WHATSAPP_VERIFY_TOKEN)),
    WHATSAPP_TOKEN: Boolean(whatsAppAccessToken(env)),
    WHATSAPP_PHONE_NUMBER_ID: Boolean(whatsAppPhoneNumberId(env)),
  }
  return {
    ready: present.WHATSAPP_VERIFY_TOKEN && present.WHATSAPP_TOKEN && present.WHATSAPP_PHONE_NUMBER_ID,
    missing: Object.keys(present).filter((name) => !present[name]),
    callbackPath: '/api/channels/whatsapp',
  }
}

function graphError(payload) {
  const err = payload?.error || null
  if (!err) return null
  return {
    code: err.code || null,
    subcode: err.error_subcode || null,
    type: err.type || null,
    message: String(err.message || '').slice(0, 300),
  }
}

async function graphRequest(path, token, fetchImpl, env = process.env, options = {}) {
  const headers = { Authorization: `Bearer ${token}` }
  if (options.body) headers['Content-Type'] = 'application/json'
  const response = await fetchImpl(whatsAppGraphUrl(path, env), {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const payload = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, payload, error: graphError(payload) }
}

async function debugWhatsAppToken(token, fetchImpl, env) {
  try {
    const result = await graphRequest(
      `debug_token?input_token=${encodeURIComponent(token)}`,
      token,
      fetchImpl,
      env,
    )
    const data = result.payload?.data || {}
    return {
      ok: Boolean(result.ok && data.is_valid),
      type: data.type || null,
      appId: data.app_id ? String(data.app_id) : null,
      expiresAt: data.expires_at || 0,
      scopes: Array.isArray(data.scopes) ? data.scopes.slice(0, 20) : [],
      error: result.error,
    }
  } catch {
    return { ok: false, type: null, appId: null, expiresAt: 0, scopes: [], error: { code: null, type: 'network', message: 'Token debug failed' } }
  }
}

async function discoverWhatsAppPhones(token, fetchImpl, env) {
  const phones = []
  const seen = new Set()
  try {
    const businesses = await graphRequest('me/businesses?fields=id,name', token, fetchImpl, env)
    for (const business of businesses.payload?.data || []) {
      const businessId = String(business?.id || '').trim()
      if (!businessId) continue
      for (const edge of ['owned_whatsapp_business_accounts', 'client_whatsapp_business_accounts']) {
        const accounts = await graphRequest(`${businessId}/${edge}?fields=id,name`, token, fetchImpl, env)
        for (const account of accounts.payload?.data || []) {
          const wabaId = String(account?.id || '').trim()
          if (!wabaId || seen.has(wabaId)) continue
          seen.add(wabaId)
          const numbers = await graphRequest(
            `${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,status`,
            token,
            fetchImpl,
            env,
          )
          for (const number of numbers.payload?.data || []) {
            phones.push({
              phoneNumberId: String(number?.id || ''),
              displayPhoneNumber: number?.display_phone_number || null,
              verifiedName: number?.verified_name || null,
              status: number?.status || null,
              wabaId,
            })
          }
        }
      }
    }
    return {
      ok: businesses.ok,
      phones,
      error: businesses.error,
    }
  } catch {
    return { ok: false, phones, error: { code: null, type: 'network', message: 'Phone discovery failed' } }
  }
}

function graphHint(graph, discovered) {
  if (graph.ok) return null
  if (graph.error?.code === 190) return 'WhatsApp token is invalid or expired. Generate a new system-user token.'
  const ids = (discovered?.phones || []).map((row) => row.phoneNumberId).filter(Boolean)
  if (graph.error?.code === 100 && ids.length && !ids.includes(graph.phoneNumberId)) {
    return 'Configured phone number ID is not visible to this token. Use one of the discovered phone number IDs.'
  }
  if (graph.error?.code === 100 && !ids.length) {
    return 'Token is valid enough to call Meta, but this system user cannot see the WhatsApp phone number. Assign the WhatsApp account and Messaging account, then generate a new token. An Admin system user is more reliable than an Employee system user.'
  }
  return graph.error?.message || 'WhatsApp Graph check failed.'
}

/** Checks whether WHATSAPP_TOKEN can read WHATSAPP_PHONE_NUMBER_ID. Never returns the token. */
export async function checkWhatsAppGraph(env = process.env, fetchImpl = fetch) {
  const token = whatsAppAccessToken(env)
  const phoneId = whatsAppPhoneNumberId(env)
  if (!token || !phoneId) {
    return { ok: false, status: 0, phoneNumberId: phoneId || null, displayPhoneNumber: null, error: 'missing_token_or_phone_id' }
  }
  try {
    const result = await graphRequest(
      `${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name,status`,
      token,
      fetchImpl,
      env,
    )
    const debug = await debugWhatsAppToken(token, fetchImpl, env)
    const discovered = result.ok ? { ok: true, phones: [], error: null } : await discoverWhatsAppPhones(token, fetchImpl, env)
    const graph = {
      ok: result.ok,
      status: result.status,
      phoneNumberId: phoneId,
      displayPhoneNumber: result.payload?.display_phone_number || null,
      verifiedName: result.payload?.verified_name || null,
      phoneStatus: result.payload?.status || null,
      error: result.error,
      token: {
        present: true,
        length: token.length,
        looksLikeMetaToken: /^EAA/i.test(token),
        debug,
      },
      discoveredPhones: discovered.phones,
    }
    graph.hint = graphHint(graph, discovered)
    return graph
  } catch {
    return { ok: false, status: 0, phoneNumberId: phoneId, displayPhoneNumber: null, error: { code: null, type: 'network', message: 'Graph request failed' } }
  }
}

export async function ensureWhatsAppAppSubscribed(env = process.env, fetchImpl = fetch) {
  const token = whatsAppAccessToken(env)
  const phoneId = whatsAppPhoneNumberId(env)
  if (!token || !phoneId) return { ok: false, skipped: true, reason: 'missing_token_or_phone_id' }
  const graph = await checkWhatsAppGraph(env, fetchImpl)
  const match = (graph.discoveredPhones || []).find((row) => row.phoneNumberId === phoneId)
  let wabaId = match?.wabaId || ''
  if (!wabaId && graph.ok) {
    const discovered = await discoverWhatsAppPhones(token, fetchImpl, env)
    wabaId = (discovered.phones || []).find((row) => row.phoneNumberId === phoneId)?.wabaId || ''
  }
  if (!wabaId) return { ok: false, skipped: true, reason: graph.ok ? 'waba_not_found' : 'graph_not_ready', graphOk: graph.ok }
  try {
    const result = await graphRequest(`${wabaId}/subscribed_apps`, token, fetchImpl, env, { method: 'POST' })
    return { ok: result.ok, wabaId, status: result.status, error: result.error }
  } catch (error) {
    return { ok: false, wabaId, error: { code: null, type: 'network', message: String(error?.message || error).slice(0, 200) } }
  }
}

export function verifyWhatsAppChallenge(query, env = process.env) {
  const expected = sanitizeWhatsAppVerifyToken(env.WHATSAPP_VERIFY_TOKEN)
  const mode = String(query['hub.mode'] || '')
  const token = sanitizeWhatsAppVerifyToken(query['hub.verify_token'])
  if (mode === 'subscribe' && expected && token === expected) {
    return { ok: true, challenge: String(query['hub.challenge'] ?? '') }
  }
  return { ok: false }
}
