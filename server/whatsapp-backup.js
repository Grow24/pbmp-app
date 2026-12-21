/** WhatsApp history backup files for the phone that is chatting with PBMP. */

const BACKUP_MAX_BYTES = 8 * 1024 * 1024

function cleanPhrase(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[!?.,…]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanSender(sender) {
  return String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
}

export function readWhatsAppBackupCommand(text) {
  const value = cleanPhrase(text)
  if (!value) return ''
  if ([
    'auto backup off',
    'automatic backup off',
    'stop auto backup',
    'auto backup band',
  ].includes(value)) return 'auto-off'
  if ([
    'auto backup',
    'auto backup on',
    'automatic backup',
    'automatic backup on',
    'auto backup chalu',
  ].includes(value)) return 'auto-on'
  if ([
    'backup',
    'backup history',
    'whatsapp backup',
    'backup whatsapp history',
    'mera backup',
    'backup bhejo',
    'history backup',
  ].includes(value)) return 'manual'
  if ([
    'backup to pc',
    'transfer to pc',
    'transfer backup',
    'syncthing',
    'pc backup',
  ].includes(value)) return 'transfer'
  if ([
    'store backup',
    'store chat',
    'import backup',
    'export to database',
    'save backup to database',
    'database backup',
  ].includes(value)) return 'store'
  return ''
}

export const BACKUP_PC_FOLDER = 'PBMP-WhatsApp-Backup'

export function whatsAppBackupTransferText(filename = 'whatsapp-history.txt') {
  const file = String(filename || 'whatsapp-history.txt').trim() || 'whatsapp-history.txt'
  return [
    'This WhatsApp history file can be transferred from this phone to a local PC with Syncthing.',
    '1. Download the file on this phone.',
    `2. On the phone, open Syncthing and share a folder named ${BACKUP_PC_FOLDER}.`,
    `3. Copy ${file} into that folder.`,
    `4. On the local PC, open Syncthing and share the same ${BACKUP_PC_FOLDER} folder with this phone.`,
    '5. When both devices are connected, Syncthing copies the file to the PC.',
    '6. On the local PC, WhatsApp Chat Exporter reads that folder and stores the chat in the database.',
    '7. To store the chat on the server, send store backup, or send the history file back to this chat.',
    'Another phone-to-PC transfer tool can be used in the same way.',
  ].join('\n')
}

export function formatBackupPhone(sender) {
  const digits = String(sender || '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  }
  return digits ? `+${digits}` : String(sender || 'whatsapp')
}

function formatBackupTime(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function buildWhatsAppHistoryBackup({ sender, messages, savedAt = new Date() }) {
  const rows = Array.isArray(messages) ? messages : []
  const lines = [
    'PBMP WhatsApp history backup',
    `Phone: ${formatBackupPhone(sender)}`,
    `Saved: ${formatBackupTime(savedAt)} IST`,
    `Messages: ${rows.length}`,
    '',
    'This file is the chat history with the PBMP WhatsApp number.',
    'Download it on this phone to keep a copy.',
    `To copy it to a local PC, put this file in the Syncthing folder ${BACKUP_PC_FOLDER}.`,
    'On the local PC, WhatsApp Chat Exporter reads that folder and stores the chat in the database.',
    'To store the chat on the server, send store backup, or send this file back to the PBMP WhatsApp chat.',
    '',
  ]
  for (const row of rows) {
    const who = row?.direction === 'out' ? 'PBMP' : 'You'
    const when = formatBackupTime(row?.createdAt || row?.created_at)
    const text = String(row?.text || '').replace(/\r\n/g, '\n').trim()
    if (!text) continue
    lines.push(`[${when || 'time unknown'}] ${who}: ${text}`)
  }
  let body = `${lines.join('\n')}\n`
  let bytes = Buffer.from(body, 'utf8')
  let truncated = false
  if (bytes.length > BACKUP_MAX_BYTES) {
    truncated = true
    const kept = []
    let size = 0
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      const row = rows[index]
      const who = row?.direction === 'out' ? 'PBMP' : 'You'
      const when = formatBackupTime(row?.createdAt || row?.created_at)
      const text = String(row?.text || '').replace(/\r\n/g, '\n').trim()
      if (!text) continue
      const line = `[${when || 'time unknown'}] ${who}: ${text}`
      const next = Buffer.byteLength(`${line}\n`, 'utf8')
      if (size + next > BACKUP_MAX_BYTES - 800) break
      kept.push(line)
      size += next
    }
    kept.reverse()
    body = [
      'PBMP WhatsApp history backup',
      `Phone: ${formatBackupPhone(sender)}`,
      `Saved: ${formatBackupTime(savedAt)} IST`,
      `Messages in this file: ${kept.length}`,
      '',
      'This file keeps the newest messages. Older messages were left out because the full history was too large for one phone file.',
      'Download it on this phone to keep a copy.',
    `To copy it to a local PC, put this file in the Syncthing folder ${BACKUP_PC_FOLDER}.`,
    'On the local PC, WhatsApp Chat Exporter reads that folder and stores the chat in the database.',
    'To store the chat on the server, send store backup, or send this file back to the PBMP WhatsApp chat.',
    '',
      ...kept,
      '',
    ].join('\n')
    bytes = Buffer.from(body, 'utf8')
  }
  const stamp = savedAt.toISOString().slice(0, 10)
  return {
    bytes,
    mime: 'text/plain',
    filename: `whatsapp-history-${stamp}.txt`,
    messageCount: rows.length,
    truncated,
  }
}

export function whatsAppBackupCaption(kind, truncated = false) {
  const saved = truncated
    ? 'Newest WhatsApp history is in this file. Download it on your phone to keep a copy.'
    : 'WhatsApp history backup. Download this file on your phone to keep a copy.'
  if (kind === 'auto' || kind === 'auto-on') {
    return `${saved} Auto backup is on. PBMP will send a new file once a day while this chat is open. Send auto backup off to stop. The next message has the Syncthing steps for copying this file to a local PC.`
  }
  return `${saved} Send backup again for a new copy. Send auto backup on to receive a new file once a day. The next message has the Syncthing steps for copying this file to a local PC.`
}

export async function listWhatsAppHistory(pool, sender) {
  const clean = cleanSender(sender)
  if (!clean) return []
  const [rows] = await pool.query(
    `SELECT direction, text, created_at
     FROM whatsapp_messages
     WHERE sender = ?
     ORDER BY id ASC`,
    [clean],
  )
  return rows.map((row) => ({
    direction: row.direction,
    text: row.text,
    createdAt: row.created_at,
  }))
}

export async function setWhatsAppAutoBackup(pool, sender, enabled) {
  const clean = cleanSender(sender)
  if (!clean) return false
  await pool.query(
    `INSERT INTO whatsapp_history_backups (sender, auto_backup)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE auto_backup = VALUES(auto_backup)`,
    [clean, enabled ? 1 : 0],
  )
  return true
}

export async function markWhatsAppBackupSent(pool, sender) {
  const clean = cleanSender(sender)
  if (!clean) return
  await pool.query(
    `INSERT INTO whatsapp_history_backups (sender, auto_backup, last_sent_at)
     VALUES (?, 0, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE last_sent_at = CURRENT_TIMESTAMP`,
    [clean],
  )
}

export async function listDueWhatsAppBackups(pool) {
  const [rows] = await pool.query(
    `SELECT b.sender
     FROM whatsapp_history_backups b
     WHERE b.auto_backup = 1
       AND EXISTS (
         SELECT 1
         FROM whatsapp_messages m
         WHERE m.sender = b.sender
           AND m.direction = 'in'
           AND m.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
       )
       AND (
         b.last_sent_at IS NULL
         OR b.last_sent_at <= DATE_SUB(NOW(), INTERVAL 24 HOUR)
       )
       AND EXISTS (
         SELECT 1
         FROM whatsapp_messages newer
         WHERE newer.sender = b.sender
           AND (b.last_sent_at IS NULL OR newer.created_at > b.last_sent_at)
       )`,
  )
  return rows.map((row) => row.sender).filter(Boolean)
}
