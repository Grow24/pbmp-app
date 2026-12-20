/** Remember an accepted WhatsApp send until Meta reports delivery or failure. */

export async function saveOutboundReceipt(pool, row) {
  const id = String(row?.id || '').trim()
  const recipient = String(row?.recipient || '').trim()
  const text = String(row?.text || '').trim()
  if (!id || !recipient || !text) return false
  await pool.query(
    `INSERT INTO whatsapp_outbound_receipts (wa_message_id, recipient, reply_text, status)
     VALUES (?, ?, ?, 'accepted')
     ON DUPLICATE KEY UPDATE recipient = VALUES(recipient), reply_text = VALUES(reply_text)`,
    [id.slice(0, 128), recipient.slice(0, 80), text.slice(0, 4000)],
  )
  return true
}

export async function markOutboundStatus(pool, id, status, errorCode = null) {
  const key = String(id || '').trim()
  if (!key) return false
  await pool.query(
    `UPDATE whatsapp_outbound_receipts
     SET status = ?, error_code = ?
     WHERE wa_message_id = ?`,
    [String(status || '').slice(0, 24), errorCode == null ? null : Number(errorCode) || null, key.slice(0, 128)],
  )
  return true
}

export async function claimFailedOutboundRetry(pool, id) {
  const key = String(id || '').trim()
  if (!key) return null
  const [result] = await pool.query(
    `UPDATE whatsapp_outbound_receipts
     SET retries = retries + 1, status = 'retrying'
     WHERE wa_message_id = ? AND status = 'failed' AND retries < 1`,
    [key.slice(0, 128)],
  )
  if (!result.affectedRows) return null
  const [rows] = await pool.query(
    `SELECT recipient, reply_text AS replyText
     FROM whatsapp_outbound_receipts
     WHERE wa_message_id = ?
     LIMIT 1`,
    [key.slice(0, 128)],
  )
  return rows[0] || null
}
