import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { scheduleWacrmOutboundMirror } from './whatsapp-wacrm-outbound-mirror.js'

export function inboxKeyConfigured(env = process.env) {
  return Boolean(String(env.WHATSAPP_INBOX_KEY || '').trim())
}

export function inboxKeyMatches(provided, env = process.env) {
  const want = String(env.WHATSAPP_INBOX_KEY || '').trim()
  const got = String(provided || '').trim()
  if (!want || !got) return false
  const a = createHash('sha256').update(want).digest()
  const b = createHash('sha256').update(got).digest()
  return timingSafeEqual(a, b)
}

export async function saveWhatsAppMessage(pool, row) {
  const sender = String(row.sender || '').replace(/[^\w.+-]/g, '').slice(0, 80) || 'whatsapp'
  const direction = row.direction === 'out' ? 'out' : 'in'
  const text = String(row.text || '').slice(0, 8000)
  if (!text) return
  await pool.query(
    `INSERT INTO whatsapp_messages (public_id, wa_message_id, sender, direction, text, sent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      row.waMessageId ? String(row.waMessageId).slice(0, 128) : null,
      sender,
      direction,
      text,
      row.sent == null ? null : row.sent ? 1 : 0,
    ],
  )
  // Mirror PBMP outbound text into WACRM Inbox (store-only, no Graph re-send).
  scheduleWacrmOutboundMirror({
    sender,
    direction,
    text,
    waMessageId: row.waMessageId,
  })
}

export async function listWhatsAppThreads(pool) {
  const [rows] = await pool.query(
    `SELECT m.sender, m.text AS preview, m.direction, m.created_at AS last_at, c.message_count
     FROM whatsapp_messages m
     INNER JOIN (
       SELECT sender, MAX(id) AS last_id, COUNT(*) AS message_count
       FROM whatsapp_messages
       GROUP BY sender
     ) c ON c.last_id = m.id
     ORDER BY m.id DESC
     LIMIT 200`,
  )
  return rows.map((row) => ({
    sender: row.sender,
    preview: row.preview,
    direction: row.direction,
    lastAt: row.last_at,
    messageCount: Number(row.message_count) || 0,
  }))
}

export async function listWhatsAppThread(pool, sender, limit = 500) {
  const clean = String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
  if (!clean) return []
  const take = Math.max(1, Math.min(500, Number(limit) || 500))
  const [rows] = await pool.query(
    `SELECT public_id, sender, direction, text, sent, created_at
     FROM (
       SELECT public_id, sender, direction, text, sent, created_at, id
       FROM whatsapp_messages
       WHERE sender = ?
       ORDER BY id DESC
       LIMIT ?
     ) recent
     ORDER BY id ASC`,
    [clean, take],
  )
  return rows.map((row) => ({
    id: row.public_id,
    sender: row.sender,
    direction: row.direction,
    text: row.text,
    sent: row.sent == null ? null : Boolean(row.sent),
    createdAt: row.created_at,
  }))
}
