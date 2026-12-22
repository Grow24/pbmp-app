/** Hold WhatsApp text, video, and images until Send forwards them. */

import { readWhatsAppApiCall } from './whatsapp-api-call.js'

const WAIT_MS = 12 * 60 * 60 * 1000
const MAX_IMAGE_DATA = 8_000_000

function cleanSender(sender) {
  return String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
}

export function readWhatsAppWaitKeyword(text) {
  const value = String(text || '').trim().replace(/[.!]+$/, '')
  if (/^wait$/i.test(value)) return 'wait'
  if (/^send$/i.test(value)) return 'send'
  return ''
}

export function whatsAppWaitStartReply() {
  return [
    'Waiting. Send the text, video, or images.',
    'PBMP will not forward them yet.',
    'You can also send the API line:',
    '<Service provider> <API name> <input> <output>',
    'Then send Send.',
  ].join('\n')
}

export function whatsAppWaitNothingReply() {
  return 'Nothing is waiting. Send Wait first, then send the text, video, or images.'
}

export function whatsAppWaitEmptyReply() {
  return 'PBMP is waiting, but no material has arrived yet. Send text, video, or images, then send Send.'
}

export function whatsAppWaitSavedReply(count) {
  const total = Number(count) || 0
  return [
    `Saved. ${total} item${total === 1 ? '' : 's'} ${total === 1 ? 'is' : 'are'} waiting.`,
    'Send more text, video, or images, or send Send.',
  ].join('\n')
}

export function whatsAppWaitApiReply(apiText) {
  return [
    'Saved the API call for Send.',
    String(apiText || '').trim(),
    'PBMP is still waiting. Send more material, or send Send.',
  ].filter(Boolean).join('\n')
}

export function materialText(materials) {
  return (Array.isArray(materials) ? materials : []).map((item, index) => {
    const kind = item?.kind === 'image' ? 'Image' : item?.kind === 'video' ? 'Video' : 'Text'
    const body = String(item?.text || '').trim()
    return `${index + 1}. ${kind}${body ? `: ${body}` : ''}`
  }).join('\n')
}

export function materialImages(materials) {
  return (Array.isArray(materials) ? materials : [])
    .map((item) => String(item?.imageData || '').trim())
    .filter((value) => value.startsWith('data:image/'))
    .slice(0, 4)
}

export function mergeWaitMaterialIntoApiCall(call, materials, defaultModel = '') {
  if (!call || call.error) return call
  const text = materialText(materials)
  const images = materialImages(materials)
  if (!text && !images.length) return call
  const input = { ...(call.input || {}) }
  const method = String(input.method || input._method || '').trim().toUpperCase()
  const api = String(call.api || '').trim().toLowerCase()
  if (method === 'GET' || method === 'HEAD' || api.includes('billing/')) return call

  const userContent = images.length
    ? [
      { type: 'text', text: text || 'Look at this material and answer.' },
      ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
    ]
    : text

  if (Array.isArray(input.messages)) {
    input.messages = [...input.messages, { role: 'user', content: userContent }]
  } else if (api.includes('chat/completions') || api.includes('/messages') || api.endsWith('messages')) {
    input.messages = [{ role: 'user', content: userContent }]
    if (!input.model && defaultModel) input.model = defaultModel
  } else {
    const field = ['prompt', 'input', 'text', 'content'].find((key) => typeof input[key] === 'string' && input[key].trim())
    if (field) input[field] = [input[field], text].filter(Boolean).join('\n')
    else input.prompt = text
  }
  if (!input.method) input.method = 'POST'
  return { ...call, input }
}

export async function ensureWhatsAppWaitSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_wait_sessions (
      sender VARCHAR(80) PRIMARY KEY,
      api_text TEXT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_wait_materials (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      body_text TEXT NULL,
      image_data MEDIUMTEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY sender_created (sender, id)
    )
  `)
}

function sessionFresh(updatedAt) {
  const updated = new Date(updatedAt).getTime()
  return Number.isFinite(updated) && Date.now() - updated <= WAIT_MS
}

export async function clearWhatsAppWait(pool, sender) {
  const who = cleanSender(sender)
  if (!who) return false
  await ensureWhatsAppWaitSchema(pool)
  await pool.query('DELETE FROM whatsapp_wait_materials WHERE sender = ?', [who])
  await pool.query('DELETE FROM whatsapp_wait_sessions WHERE sender = ?', [who])
  return true
}

export async function startWhatsAppWait(pool, sender) {
  const who = cleanSender(sender)
  if (!who) return false
  await clearWhatsAppWait(pool, who)
  await pool.query(
    'INSERT INTO whatsapp_wait_sessions (sender, api_text) VALUES (?, NULL)',
    [who],
  )
  return true
}

export async function loadWhatsAppWait(pool, sender) {
  const who = cleanSender(sender)
  if (!who) return { active: false, apiText: '', materials: [] }
  await ensureWhatsAppWaitSchema(pool)
  const [sessions] = await pool.query(
    'SELECT api_text, updated_at FROM whatsapp_wait_sessions WHERE sender = ?',
    [who],
  )
  const session = sessions[0]
  if (!session || !sessionFresh(session.updated_at)) {
    if (session) await clearWhatsAppWait(pool, who)
    return { active: false, apiText: '', materials: [] }
  }
  const [rows] = await pool.query(
    `SELECT kind, body_text, image_data
     FROM whatsapp_wait_materials
     WHERE sender = ?
     ORDER BY id ASC`,
    [who],
  )
  return {
    active: true,
    apiText: String(session.api_text || '').trim(),
    materials: rows.map((row) => ({
      kind: row.kind,
      text: String(row.body_text || ''),
      imageData: String(row.image_data || ''),
    })),
  }
}

export async function whatsAppWaitActive(pool, sender) {
  const bundle = await loadWhatsAppWait(pool, sender)
  return Boolean(bundle.active)
}

export async function saveWhatsAppWaitApi(pool, sender, apiText) {
  const who = cleanSender(sender)
  const text = String(apiText || '').trim().slice(0, 2000)
  if (!who || !text || !readWhatsAppApiCall(text)) return false
  await ensureWhatsAppWaitSchema(pool)
  const [result] = await pool.query(
    `UPDATE whatsapp_wait_sessions
     SET api_text = ?, updated_at = CURRENT_TIMESTAMP
     WHERE sender = ?`,
    [text, who],
  )
  return Boolean(result?.affectedRows)
}

export async function saveWhatsAppWaitMaterial(pool, sender, material) {
  const who = cleanSender(sender)
  if (!who) return 0
  await ensureWhatsAppWaitSchema(pool)
  const kind = ['text', 'image', 'video'].includes(material?.kind) ? material.kind : 'text'
  const text = String(material?.text || '').trim().slice(0, 8000)
  let imageData = String(material?.imageData || '')
  if (imageData && (!imageData.startsWith('data:image/') || imageData.length > MAX_IMAGE_DATA)) imageData = ''
  if (!text && !imageData) return 0
  await pool.query(
    `INSERT INTO whatsapp_wait_materials (sender, kind, body_text, image_data)
     VALUES (?, ?, ?, ?)`,
    [who, kind, text || null, imageData || null],
  )
  await pool.query(
    'UPDATE whatsapp_wait_sessions SET updated_at = CURRENT_TIMESTAMP WHERE sender = ?',
    [who],
  )
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS count FROM whatsapp_wait_materials WHERE sender = ?',
    [who],
  )
  return Number(rows[0]?.count) || 0
}
