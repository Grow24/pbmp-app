/** Download and describe WhatsApp Cloud API media. Never logs the access token. */

import { whatsAppAccessToken, whatsAppGraphUrl, whatsAppPhoneNumberId } from './whatsapp-channel.js'

const IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])

export function isImageMime(mime) {
  return IMAGE_MIMES.has(String(mime || '').split(';')[0].trim().toLowerCase())
}

export function imageMimeFromName(name) {
  const value = String(name || '').trim().toLowerCase()
  if (value.endsWith('.jpg') || value.endsWith('.jpeg')) return 'image/jpeg'
  if (value.endsWith('.png')) return 'image/png'
  if (value.endsWith('.webp')) return 'image/webp'
  return ''
}

export function sniffImageMime(bytes) {
  if (!bytes?.length) return ''
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes.length >= 12
    && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'image/webp'
  return ''
}

export function isWhatsAppImageMedia(item) {
  const media = item?.media
  if (!media?.id) return false
  if (item.kind === 'image' || media.kind === 'image') return true
  if (item.kind !== 'document' && media.kind !== 'document') return false
  return isImageMime(media.mime) || Boolean(imageMimeFromName(media.filename))
}

export function mediaFromMessage(msg) {
  const kind = String(msg?.type || '')
  const block = msg?.[kind]
  if (!block || typeof block !== 'object') return null
  const id = String(block.id || '').trim()
  if (!id) return null
  return {
    id,
    mime: String(block.mime_type || block.mimeType || '').trim(),
    filename: String(block.filename || '').trim(),
    url: String(block.url || '').trim(),
    kind,
    voice: Boolean(block.voice),
  }
}

function mediaHeaders(token) {
  // lookaside.fbsbx.com can answer Node's default fetch with an HTML page.
  return {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'curl/8.5.0',
  }
}

function looksLikeErrorBody(bytes) {
  if (!bytes?.length) return true
  const start = bytes.subarray(0, 64).toString('utf8').trim().toLowerCase()
  return start.startsWith('<!doctype') || start.startsWith('<html') || start.startsWith('{')
}

async function fetchWhatsAppMediaUrl(url, token, fetchImpl) {
  let lastError = { code: null, type: 'download', message: 'media_download_failed' }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const file = await fetchImpl(String(url), {
        headers: mediaHeaders(token),
        signal: AbortSignal.timeout(20000),
      })
      if (!file.ok) {
        lastError = { code: file.status, type: 'download', message: 'media_download_failed' }
        continue
      }
      const bytes = Buffer.from(await file.arrayBuffer())
      const mime = String(file.headers.get('content-type') || '').split(';')[0].trim()
      if (looksLikeErrorBody(bytes)) {
        lastError = { code: file.status, type: 'download', message: 'media_download_not_a_file' }
        continue
      }
      return { ok: true, bytes, mime, error: null }
    } catch (error) {
      lastError = {
        code: null,
        type: 'network',
        message: String(error?.message || 'media_download_failed').slice(0, 300),
      }
    }
  }
  return { ok: false, bytes: null, mime: '', error: lastError }
}

export async function downloadWhatsAppMedia(mediaId, env = process.env, fetchImpl = fetch, extra = {}) {
  const token = whatsAppAccessToken(env)
  const phoneId = whatsAppPhoneNumberId(env)
  const id = String(mediaId || '').trim()
  const fallbackUrl = String(extra?.url || '').trim()
  if (!token || (!id && !fallbackUrl)) {
    return { ok: false, bytes: null, mime: '', error: { code: null, type: 'config', message: 'missing_token_or_media_id' } }
  }
  try {
    if (id) {
      const query = phoneId ? `?phone_number_id=${encodeURIComponent(phoneId)}` : ''
      const meta = await fetchImpl(`${whatsAppGraphUrl(encodeURIComponent(id), env)}${query}`, {
        headers: mediaHeaders(token),
        signal: AbortSignal.timeout(20000),
      })
      const info = await meta.json().catch(() => ({}))
      if (meta.ok && info.url) {
        const downloaded = await fetchWhatsAppMediaUrl(info.url, token, fetchImpl)
        if (downloaded.ok) {
          const mime = String(info.mime_type || downloaded.mime || '').split(';')[0].trim()
          return { ok: true, bytes: downloaded.bytes, mime, error: null }
        }
        if (!fallbackUrl) return downloaded
      } else if (!fallbackUrl) {
        const err = info?.error || {}
        return {
          ok: false,
          bytes: null,
          mime: '',
          error: {
            code: err.code || meta.status,
            type: err.type || null,
            message: String(err.message || meta.statusText || 'media_lookup_failed').slice(0, 300),
          },
        }
      }
    }
    return await fetchWhatsAppMediaUrl(fallbackUrl, token, fetchImpl)
  } catch (error) {
    return {
      ok: false,
      bytes: null,
      mime: '',
      error: { code: null, type: 'network', message: String(error?.message || 'media_download_failed').slice(0, 300) },
    }
  }
}
