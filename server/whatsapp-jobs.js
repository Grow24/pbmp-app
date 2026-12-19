/** Keep an inbound WhatsApp message until its reply is sent. A restart can finish it. */

export async function saveWhatsAppJob(pool, item) {
  const id = String(item?.id || '').trim()
  if (!id) return false
  await pool.query(
    `INSERT INTO whatsapp_inbound_jobs (wa_message_id, item_json, status)
     VALUES (?, ?, 'pending')
     ON DUPLICATE KEY UPDATE item_json = VALUES(item_json)`,
    [id.slice(0, 128), JSON.stringify(item)],
  )
  return true
}

export async function finishWhatsAppJob(pool, id) {
  const key = String(id || '').trim()
  if (!key) return false
  await pool.query(
    `UPDATE whatsapp_inbound_jobs SET status = 'done' WHERE wa_message_id = ?`,
    [key.slice(0, 128)],
  )
  return true
}

export async function listPendingWhatsAppJobs(pool) {
  const [rows] = await pool.query(
    `SELECT item_json
     FROM whatsapp_inbound_jobs
     WHERE status <> 'done'
     ORDER BY created_at ASC
     LIMIT 20`,
  )
  const items = []
  for (const row of rows) {
    try {
      const item = JSON.parse(row.item_json)
      if (item && typeof item === 'object') items.push(item)
    } catch {
      // A damaged row cannot be answered. Leave it pending for inspection.
    }
  }
  return items
}
