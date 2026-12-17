/**
 * Fan-out a Meta WhatsApp Cloud webhook to WACRM without moving the number.
 * Meta still posts only to PBMP. This is an HTTP copy — it does not call Graph /messages.
 */

export function wacrmWebhookUrl(env = process.env) {
  return String(env.WACRM_WEBHOOK_URL || '').trim().replace(/\/$/, '')
}

export function shouldForwardWhatsAppWebhook(env = process.env) {
  return Boolean(wacrmWebhookUrl(env))
}

function headerValue(req, name) {
  if (typeof req.get === 'function') {
    const value = req.get(name)
    if (value) return String(value)
  }
  const headers = req.headers || {}
  const found = headers[name] ?? headers[name.toLowerCase()]
  return found ? String(found) : ''
}

function pickForwardHeaders(req) {
  const headers = {
    'Content-Type': headerValue(req, 'content-type') || 'application/json',
    'X-Pbmp-Webhook-Forward': '1',
  }
  const sig256 = headerValue(req, 'x-hub-signature-256')
  const sig = headerValue(req, 'x-hub-signature')
  if (sig256) headers['X-Hub-Signature-256'] = sig256
  if (sig) headers['X-Hub-Signature'] = sig
  return headers
}

function bodyBytes(req) {
  if (Buffer.isBuffer(req.rawBody) && req.rawBody.length) return req.rawBody
  if (typeof req.rawBody === 'string' && req.rawBody) return Buffer.from(req.rawBody)
  return Buffer.from(JSON.stringify(req.body ?? {}))
}

/**
 * POST the inbound Meta payload to WACRM. Never sends a WhatsApp message to the customer.
 * Prefer fire-and-forget from the webhook handler so Meta still gets a fast 200 from PBMP.
 */
export async function forwardWhatsAppWebhookToWacrm(req, env = process.env, fetchImpl = fetch) {
  const url = wacrmWebhookUrl(env)
  if (!url) return { ok: false, skipped: true, reason: 'not_configured' }

  const headers = pickForwardHeaders(req)
  const body = bodyBytes(req)

  try {
    const upstream = await fetchImpl(url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(15000),
    })
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '')
      return {
        ok: false,
        skipped: false,
        status: upstream.status,
        reason: String(detail || upstream.statusText || 'forward_failed').slice(0, 300),
      }
    }
    return { ok: true, skipped: false, status: upstream.status, reason: null }
  } catch (error) {
    return {
      ok: false,
      skipped: false,
      status: 0,
      reason: String(error?.message || error || 'forward_network_error').slice(0, 300),
    }
  }
}

/** Start forward without blocking the Meta webhook response. */
export function scheduleWhatsAppWebhookForward(req, env = process.env, fetchImpl = fetch) {
  if (!shouldForwardWhatsAppWebhook(env)) return
  void forwardWhatsAppWebhookToWacrm(req, env, fetchImpl).then((result) => {
    if (result.skipped) return
    if (!result.ok) {
      console.error('WACRM WhatsApp webhook forward failed', {
        status: result.status,
        reason: result.reason,
      })
      return
    }
    console.info('WACRM WhatsApp webhook forward ok', { status: result.status })
  })
}
