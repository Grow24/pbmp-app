/** Download and describe WhatsApp Cloud API media. Never logs the access token. */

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
    kind,
    voice: Boolean(block.voice),
  }
}

export async function downloadWhatsAppMedia(mediaId, env = process.env, fetchImpl = fetch) {
  const token = String(env.WHATSAPP_TOKEN || '').trim()
  const phoneId = String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
  const id = String(mediaId || '').trim()
  if (!token || !id) {
    return { ok: false, bytes: null, mime: '', error: { code: null, type: 'config', message: 'missing_token_or_media_id' } }
  }
  try {
    const query = phoneId ? `?phone_number_id=${encodeURIComponent(phoneId)}` : ''
    const meta = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(id)}${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20000),
    })
    const info = await meta.json().catch(() => ({}))
    if (!meta.ok || !info.url) {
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
    const file = await fetchImpl(String(info.url), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60000),
    })
    if (!file.ok) {
      return {
        ok: false,
        bytes: null,
        mime: '',
        error: { code: file.status, type: 'download', message: 'media_download_failed' },
      }
    }
    const bytes = Buffer.from(await file.arrayBuffer())
    const mime = String(info.mime_type || file.headers.get('content-type') || '').split(';')[0].trim()
    return { ok: true, bytes, mime, error: null }
  } catch (error) {
    return {
      ok: false,
      bytes: null,
      mime: '',
      error: { code: null, type: 'network', message: String(error?.message || 'media_download_failed').slice(0, 300) },
    }
  }
}
