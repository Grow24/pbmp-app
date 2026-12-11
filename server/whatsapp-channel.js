import { choiceFromFlowReply } from './whatsapp-flow.js'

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
        if (text || choice || msg?.type === 'location') {
          const row = {
            from: String(msg.from || 'whatsapp'),
            text: text || (msg?.type === 'location' ? 'Shared location' : ''),
            choice,
            kind: String(msg?.type || 'text'),
            id: String(msg.id || ''),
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

function messageText(msg) {
  return String(
    msg?.text?.body
    || msg?.button?.text
    || msg?.interactive?.button_reply?.title
    || msg?.interactive?.list_reply?.title
    || msg?.interactive?.nfm_reply?.body
    || '',
  ).trim()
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

export function whatsAppReady(env = process.env) {
  const present = {
    WHATSAPP_VERIFY_TOKEN: Boolean(String(env.WHATSAPP_VERIFY_TOKEN || '').trim()),
    WHATSAPP_TOKEN: Boolean(String(env.WHATSAPP_TOKEN || '').trim()),
    WHATSAPP_PHONE_NUMBER_ID: Boolean(String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim()),
  }
  return {
    ready: present.WHATSAPP_VERIFY_TOKEN && present.WHATSAPP_TOKEN && present.WHATSAPP_PHONE_NUMBER_ID,
    missing: Object.keys(present).filter((name) => !present[name]),
    callbackPath: '/api/channels/whatsapp',
  }
}

/** Checks whether WHATSAPP_TOKEN can read WHATSAPP_PHONE_NUMBER_ID. Never returns the token. */
export async function checkWhatsAppGraph(env = process.env, fetchImpl = fetch) {
  const token = String(env.WHATSAPP_TOKEN || '').trim()
  const phoneId = String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
  if (!token || !phoneId) {
    return { ok: false, status: 0, phoneNumberId: phoneId || null, displayPhoneNumber: null, error: 'missing_token_or_phone_id' }
  }
  try {
    const upstream = await fetchImpl(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    const body = await upstream.json().catch(() => ({}))
    const err = body?.error || null
    return {
      ok: upstream.ok,
      status: upstream.status,
      phoneNumberId: phoneId,
      displayPhoneNumber: body.display_phone_number || null,
      verifiedName: body.verified_name || null,
      error: err
        ? { code: err.code || null, type: err.type || null, message: String(err.message || '').slice(0, 300) }
        : null,
    }
  } catch {
    return { ok: false, status: 0, phoneNumberId: phoneId, displayPhoneNumber: null, error: { code: null, type: 'network', message: 'Graph request failed' } }
  }
}

export function verifyWhatsAppChallenge(query, env = process.env) {
  const expected = String(env.WHATSAPP_VERIFY_TOKEN || '')
  const mode = String(query['hub.mode'] || '')
  const token = String(query['hub.verify_token'] || '')
  if (mode === 'subscribe' && expected && token === expected) {
    return { ok: true, challenge: String(query['hub.challenge'] ?? '') }
  }
  return { ok: false }
}
