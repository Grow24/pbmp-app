/**
 * After PBMP Graph-sends a WhatsApp reply, copy the text into WACRM Inbox
 * (store-only — does not call Meta again).
 *
 * Signs the body with META_APP_SECRET (same HMAC as Meta webhooks) so WACRM
 * can verify with its already-working webhook secret path.
 */

import { createHmac } from 'node:crypto'
import { wacrmWebhookUrl } from './whatsapp-wacrm-forward.js'

export function wacrmOutboundMirrorUrl(env = process.env) {
  const webhook = wacrmWebhookUrl(env)
  if (!webhook) return ''
  if (webhook.includes('/api/whatsapp/mirror-outbound')) return webhook
  return webhook.replace(/\/api\/whatsapp\/webhook\/?$/, '/api/whatsapp/mirror-outbound')
}

function firstMetaAppSecret(env = process.env) {
  return (
    String(env.META_APP_SECRET || '')
      .split(',')
      .map((s) => s.trim())
      .find(Boolean) || ''
  )
}

function mirrorAuthSecret(env = process.env) {
  return String(env.WACRM_MIRROR_SECRET || '').trim() || firstMetaAppSecret(env)
}

export function shouldMirrorOutboundToWacrm(env = process.env) {
  return Boolean(wacrmOutboundMirrorUrl(env) && (firstMetaAppSecret(env) || mirrorAuthSecret(env)))
}

function signBody(rawBody, secret) {
  return (
    'sha256=' + createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
  )
}

export async function mirrorOutboundToWacrm(
  { phone, text, waMessageId },
  env = process.env,
  fetchImpl = fetch,
) {
  const url = wacrmOutboundMirrorUrl(env)
  const metaSecret = firstMetaAppSecret(env)
  const headerSecret = mirrorAuthSecret(env)
  const bodyText = String(text || '').trim()
  const digits = String(phone || '').replace(/\D/g, '')
  if (!url || !bodyText || !digits) {
    return { ok: false, skipped: true, reason: 'not_configured_or_empty' }
  }
  if (!metaSecret && !headerSecret) {
    return { ok: false, skipped: true, reason: 'not_configured_or_empty' }
  }

  const payload = {
    phone: digits,
    text: bodyText.slice(0, 8000),
    ...(waMessageId ? { wa_message_id: String(waMessageId).slice(0, 128) } : {}),
  }
  const rawBody = JSON.stringify(payload)
  const headers = {
    'Content-Type': 'application/json',
  }
  if (metaSecret) {
    headers['X-Hub-Signature-256'] = signBody(rawBody, metaSecret)
  }
  if (headerSecret) {
    headers['X-Pbmp-Mirror-Secret'] = headerSecret
  }

  try {
    const upstream = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: AbortSignal.timeout(15000),
    })
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '')
      return {
        ok: false,
        skipped: false,
        status: upstream.status,
        reason: String(detail || upstream.statusText || 'mirror_failed').slice(0, 300),
      }
    }
    return { ok: true, skipped: false, status: upstream.status, reason: null }
  } catch (error) {
    return {
      ok: false,
      skipped: false,
      status: 0,
      reason: String(error?.message || error || 'mirror_network_error').slice(0, 300),
    }
  }
}

export function scheduleWacrmOutboundMirror(row, env = process.env, fetchImpl = fetch) {
  if (row?.direction !== 'out') return
  if (!shouldMirrorOutboundToWacrm(env)) {
    console.warn(
      'WACRM outbound mirror skipped: need WACRM_WEBHOOK_URL plus META_APP_SECRET or WACRM_MIRROR_SECRET in pbmp-workbench',
    )
    return
  }
  void mirrorOutboundToWacrm(
    {
      phone: row.sender,
      text: row.text,
      waMessageId: row.waMessageId,
    },
    env,
    fetchImpl,
  ).then((result) => {
    if (result.skipped) return
    if (!result.ok) {
      console.error('WACRM outbound mirror failed', {
        status: result.status,
        reason: result.reason,
      })
      return
    }
    console.info('WACRM outbound mirror ok', { status: result.status })
  })
}
