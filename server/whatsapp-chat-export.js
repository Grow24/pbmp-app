/** Pick up a local WhatsApp history backup and store the exported chat in MySQL. */

import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
}

const PBMP_LINE = /^\[(\d{1,2}) ([A-Za-z]{3}) (\d{4}), (\d{1,2}):(\d{2}) ([ap]m)\] (You|PBMP): (.*)$/i
const ANDROID_LINE = /^(\d{1,2}\/\d{1,2}\/\d{4}, \d{2}:\d{2}) - (You|PBMP): (.*)$/

export const DEFAULT_BACKUP_DIR = path.join(homedir(), 'PBMP-WhatsApp-Backup')

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const exporterJsonScript = path.join(scriptDir, '..', 'scripts', 'whatsapp-export-json.py')

function pad(value) {
  return String(value).padStart(2, '0')
}

function hour24(hour, meridiem) {
  let value = Number(hour)
  const pm = String(meridiem || '').toLowerCase() === 'pm'
  if (pm && value < 12) value += 12
  if (!pm && value === 12) value = 0
  return value
}

function cleanExportText(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
}

export function backupFolderPath(folder) {
  const value = String(folder || process.env.PBMP_WHATSAPP_BACKUP_DIR || DEFAULT_BACKUP_DIR).trim()
  return value || DEFAULT_BACKUP_DIR
}

export function readBackupPhone(text) {
  const match = String(text || '').match(/^Phone:\s*(.+)$/m)
  return match ? match[1].trim() : ''
}

export function convertBackupToExportedChat(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const messages = []
  for (const raw of lines) {
    const line = raw.replace(/\u00a0/g, ' ')
    const pbmp = line.match(PBMP_LINE)
    if (pbmp) {
      const month = MONTHS[pbmp[2].slice(0, 3).toLowerCase()]
      if (!month) continue
      const stamp = `${pad(pbmp[1])}/${month}/${pbmp[3]}, ${pad(hour24(pbmp[4], pbmp[6]))}:${pbmp[5]}`
      messages.push({ stamp, sender: pbmp[7], text: pbmp[8] })
      continue
    }
    const android = line.match(ANDROID_LINE)
    if (android) {
      messages.push({ stamp: android[1], sender: android[2], text: android[3] })
      continue
    }
    if (!messages.length) continue
    const extra = cleanExportText(line)
    if (!extra) continue
    messages[messages.length - 1].text = `${messages[messages.length - 1].text} ${extra}`
  }
  const exported = messages
    .map((row) => {
      const body = cleanExportText(row.text)
      if (!body) return ''
      return `${row.stamp} - ${row.sender}: ${body}`
    })
    .filter(Boolean)
  return {
    phone: readBackupPhone(text),
    messageCount: exported.length,
    text: exported.length ? `${exported.join('\n')}\n` : '',
  }
}

export function sha256Text(text) {
  return createHash('sha256').update(String(text || ''), 'utf8').digest('hex')
}

export async function listLocalBackupFiles(folder) {
  const dir = backupFolderPath(folder)
  let names = []
  try {
    names = await readdir(dir)
  } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw error
  }
  return names
    .filter((name) => /^whatsapp-history.*\.txt$/i.test(name))
    .sort()
    .map((name) => path.join(dir, name))
}

export async function ensureWhatsAppChatExportSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_chat_exports (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      source_file VARCHAR(255) NOT NULL,
      source_sha256 CHAR(64) NOT NULL,
      phone VARCHAR(40) NOT NULL DEFAULT '',
      message_count INT NOT NULL DEFAULT 0,
      exporter_version VARCHAR(32) NOT NULL DEFAULT '',
      imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_whatsapp_chat_export_sha (source_sha256)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_chat_export_messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      export_id BIGINT NOT NULL,
      line_no INT NOT NULL,
      sent_at DATETIME NULL,
      sender VARCHAR(40) NOT NULL,
      from_me TINYINT NOT NULL DEFAULT 0,
      body MEDIUMTEXT NOT NULL,
      UNIQUE KEY uniq_whatsapp_chat_export_line (export_id, line_no),
      CONSTRAINT fk_whatsapp_chat_export_messages
        FOREIGN KEY (export_id) REFERENCES whatsapp_chat_exports(id) ON DELETE CASCADE
    )
  `)
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env || process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`${command} exited ${code}`))
    })
  })
}

function exporterBin() {
  if (process.env.WTSEXPORTER) return process.env.WTSEXPORTER
  for (const candidate of [
    '/usr/local/bin/wtsexporter',
    '/usr/bin/wtsexporter',
    path.join(homedir(), '.local', 'bin', 'wtsexporter'),
  ]) {
    if (existsSync(candidate)) return candidate
  }
  return 'wtsexporter'
}

function pythonBin() {
  return process.env.PBMP_PYTHON || 'python3'
}

function sentAtFromTimestamp(timestamp) {
  const seconds = Number(timestamp)
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const pick = (type) => parts.find((part) => part.type === type)?.value
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')}`
}

export function messagesFromExporterJson(payload) {
  const chats = payload && typeof payload === 'object' ? Object.values(payload) : []
  const chat = chats.find((row) => row && typeof row === 'object' && row.messages) || null
  const raw = chat?.messages && typeof chat.messages === 'object' ? Object.entries(chat.messages) : []
  raw.sort((left, right) => Number(left[0]) - Number(right[0]))
  return raw.map(([lineNo, message], index) => {
    const fromMe = Boolean(message?.from_me)
    return {
      lineNo: Number.isFinite(Number(lineNo)) ? Number(lineNo) : index,
      sentAt: sentAtFromTimestamp(message?.timestamp),
      sender: fromMe ? 'You' : 'PBMP',
      fromMe,
      body: String(message?.data || '').trim(),
    }
  }).filter((row) => row.body)
}

export async function exportLocalChatFile(exportedPath, workDir) {
  await runCommand(exporterBin(), [
    '-e', exportedPath,
    '--assume-first-as-me',
    '--no-banner',
    '-o', path.join(workDir, 'html'),
  ], { cwd: workDir })
  const jsonPath = path.join(workDir, 'export.json')
  await runCommand(pythonBin(), [exporterJsonScript, exportedPath, jsonPath], { cwd: workDir })
  const payload = JSON.parse(await readFile(jsonPath, 'utf8'))
  return {
    messages: messagesFromExporterJson(payload),
    htmlDir: path.join(workDir, 'html'),
  }
}

export function isWhatsAppHistoryBackupName(filename) {
  return /^whatsapp-history.*\.txt$/i.test(String(filename || '').trim())
}

export async function importWhatsAppBackupText(pool, { sourceFile, text }) {
  const source = String(text || '')
  const file = path.basename(String(sourceFile || 'whatsapp-history.txt'))
  const digest = sha256Text(source)
  const [existing] = await pool.query(
    'SELECT id, message_count FROM whatsapp_chat_exports WHERE source_sha256 = ? LIMIT 1',
    [digest],
  )
  if (existing[0]) {
    return {
      skipped: true,
      file,
      exportId: existing[0].id,
      messageCount: existing[0].message_count,
    }
  }

  const converted = convertBackupToExportedChat(source)
  if (!converted.messageCount) {
    throw new Error(`${file} has no chat lines WhatsApp Chat Exporter can read`)
  }

  const workDir = await mkdtemp(path.join(tmpdir(), 'pbmp-wts-'))
  try {
    const exportedPath = path.join(workDir, 'chat.txt')
    await writeFile(exportedPath, converted.text, 'utf8')
    const exported = await exportLocalChatFile(exportedPath, workDir)
    if (exported.messages.length !== converted.messageCount) {
      throw new Error(
        `WhatsApp Chat Exporter read ${exported.messages.length} messages from ${file}, expected ${converted.messageCount}`,
      )
    }
    const version = await exporterVersion()
    const [result] = await pool.query(
      `INSERT INTO whatsapp_chat_exports
        (source_file, source_sha256, phone, message_count, exporter_version)
       VALUES (?, ?, ?, ?, ?)`,
      [file, digest, converted.phone, exported.messages.length, version],
    )
    const exportId = result.insertId
    for (const message of exported.messages) {
      await pool.query(
        `INSERT INTO whatsapp_chat_export_messages
          (export_id, line_no, sent_at, sender, from_me, body)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [exportId, message.lineNo, message.sentAt, message.sender, message.fromMe ? 1 : 0, message.body],
      )
    }
    return {
      skipped: false,
      file,
      exportId,
      messageCount: exported.messages.length,
      phone: converted.phone,
    }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

export async function importLocalWhatsAppBackup(pool, filePath) {
  const source = await readFile(filePath, 'utf8')
  return importWhatsAppBackupText(pool, { sourceFile: path.basename(filePath), text: source })
}

export function whatsAppChatExportReply(result) {
  const count = Number(result?.messageCount || 0)
  if (result?.skipped) {
    return `This WhatsApp history is already stored in the database. ${count} messages.`
  }
  return `WhatsApp Chat Exporter stored ${count} messages in the database.`
}

async function exporterVersion() {
  try {
    const { stdout } = await runCommand(pythonBin(), [
      '-c',
      'import importlib.metadata as m; print(m.version("whatsapp-chat-exporter"))',
    ])
    return String(stdout || '').trim().slice(0, 32)
  } catch {
    return ''
  }
}

export async function importLocalWhatsAppBackups(pool, folder) {
  await ensureWhatsAppChatExportSchema(pool)
  const files = await listLocalBackupFiles(folder)
  const results = []
  for (const file of files) {
    results.push(await importLocalWhatsAppBackup(pool, file))
  }
  return results
}
