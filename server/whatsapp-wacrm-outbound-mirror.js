/**
 * After PBMP Graph-sends a WhatsApp reply, copy the text into WACRM Inbox
 * (store-only — does not call Meta again).
 *
 * Requires:
 *   WACRM_WEBHOOK_URL=https://wacrm…/api/whatsapp/webhook
 *   WACRM_MIRROR_SECRET=<same value as Coolify wacrm WACRM_MIRROR_SECRET>
 */

import { wacrmWebhookUrl } from './whatsapp-wacrm-forward.js'

export function wacrmOutboundMirrorUrl(env = process.env) {
  const webhook = wacrmWebhookUrl(env)
  if (!webhook) return ''
  return webhook.replace(/\/api\/whatsapp\/webhook\/?$/, '/api/whatsapp/mirror-outbound')
}

function mirrorAuthSecret(env = process.env) {
  return (
    String(env.WACRM_MIRROR_SECRET || '').trim() ||
    String(env.META_APP_SECRET || '')
      .split(',')[0]
      ?.trim() ||
    ''
  )
}

export function shouldMirrorOutboundToWacrm(env = process.env) {
  return Boolean(wacrmOutboundMirrorUrl(env) && mirrorAuthSecret(env))
}

export async function mirrorOutboundToWacrm(
  { phone, text, waMessageId },
  env = process.env,
  fetchImpl = fetch,
) {
  const url = wacrmOutboundMirrorUrl(env)
  const secret = mirrorAuthSecret(env)
  const bodyText = String(text || '').trim()
  const digits = String(phone || '').replace(/\D/g, '')
  if (!url || !secret || !bodyText || !digits) {
    return { ok: false, skipped: true, reason: 'not_configured_or_empty' }
  }

  try {
    const upstream = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pbmp-Mirror-Secret': secret,
      },
      body: JSON.stringify({
        phone: digits,
        text: bodyText.slice(0, 8000),
        ...(waMessageId ? { wa_message_id: String(waMessageId).slice(0, 128) } : {}),
      }),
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
    if (wacrmOutboundMirrorUrl(env) && !mirrorAuthSecret(env)) {
      console.warn(
        'WACRM outbound mirror skipped: set WACRM_MIRROR_SECRET or META_APP_SECRET in pbmp-workbench',
      )
    } else if (!wacrmOutboundMirrorUrl(env)) {
      console.warn('WACRM outbound mirror skipped: WACRM_WEBHOOK_URL is not set in this container')
    }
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
