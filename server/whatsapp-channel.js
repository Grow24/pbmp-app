const seenMessages = new Map()
const SEEN_LIMIT = 500
const SEEN_MS = 10 * 60 * 1000

export function readWhatsAppTexts(body) {
  const direct = String(body?.message || body?.text || '').trim()
  if (direct) {
    return [{
      from: String(body?.from || body?.user_id || 'whatsapp'),
      text: direct,
      id: String(body?.id || ''),
    }]
  }
  const found = []
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const msg of change?.value?.messages || []) {
        const text = messageText(msg)
        if (text) found.push({ from: String(msg.from || 'whatsapp'), text, id: String(msg.id || '') })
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

export function verifyWhatsAppChallenge(query, env = process.env) {
  const expected = String(env.WHATSAPP_VERIFY_TOKEN || '')
  const mode = String(query['hub.mode'] || '')
  const token = String(query['hub.verify_token'] || '')
  if (mode === 'subscribe' && expected && token === expected) {
    return { ok: true, challenge: String(query['hub.challenge'] ?? '') }
  }
  return { ok: false }
}
