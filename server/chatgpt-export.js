/** Read a ChatGPT data export so WhatsApp can continue a chatgpt.com thread by title. */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatgptAssetId, sniffImageMime } from './chatgpt-visual.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

export function chatgptExportPath(env = process.env) {
  const configured = String(env.CHATGPT_EXPORT_PATH || '').trim()
  if (configured) return configured
  return path.join(ROOT, 'data', 'chatgpt', 'conversations.json')
}

export function cleanChatGptTitle(title) {
  return String(title || '').replace(/\s+/g, ' ').trim()
}

export function chatgptTitleKey(title) {
  return cleanChatGptTitle(title).toLowerCase().slice(0, 240)
}

function partText(part) {
  if (typeof part === 'string') return part
  if (part && typeof part === 'object' && typeof part.text === 'string') return part.text
  return ''
}

export function chatgptMessageParts(content) {
  if (!content || typeof content !== 'object') return []
  const parts = []
  if (typeof content.text === 'string' && content.text.trim() && !Array.isArray(content.parts)) {
    parts.push({ type: 'text', text: content.text.trim() })
    return parts
  }
  for (const part of Array.isArray(content.parts) ? content.parts : []) {
    if (typeof part === 'string' && part.trim()) {
      parts.push({ type: 'text', text: part.trim() })
      continue
    }
    if (part && typeof part === 'object' && part.content_type === 'image_asset_pointer') {
      const assetId = chatgptAssetId(part.asset_pointer)
      if (assetId) {
        parts.push({
          type: 'image',
          assetId,
          width: Number(part.width) || null,
          height: Number(part.height) || null,
        })
      }
      continue
    }
    const text = partText(part).trim()
    if (text) parts.push({ type: 'text', text })
  }
  if (!parts.length && typeof content.text === 'string' && content.text.trim()) {
    parts.push({ type: 'text', text: content.text.trim() })
  }
  return parts
}

export function chatgptMessageText(content) {
  return chatgptMessageParts(content)
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n\n')
    .trim()
}

function hiddenMessage(message) {
  const meta = message?.metadata || {}
  return Boolean(meta.is_visually_hidden_from_conversation) || message?.weight === 0
}

export function visibleChatGptMessages(conversation) {
  const mapping = conversation?.mapping && typeof conversation.mapping === 'object' ? conversation.mapping : {}
  const chain = []
  const seen = new Set()
  let nodeId = conversation?.current_node || ''
  while (nodeId && mapping[nodeId] && !seen.has(nodeId)) {
    seen.add(nodeId)
    chain.push(mapping[nodeId])
    nodeId = mapping[nodeId].parent || ''
  }
  const messages = []
  for (const node of chain.reverse()) {
    const message = node?.message
    if (!message || hiddenMessage(message)) continue
    const role = message?.author?.role
    if (role !== 'user' && role !== 'assistant') continue
    const parts = chatgptMessageParts(message.content)
    const text = chatgptMessageText(message.content)
    if (!text && !parts.some((part) => part.type === 'image')) continue
    messages.push({ role, text, parts })
  }
  return messages
}

export function readChatGptExport(payload) {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.conversations)
      ? payload.conversations
      : null
  if (!rows) {
    throw new Error('ChatGPT export must be conversations.json, a JSON array of chats.')
  }
  const conversations = []
  for (const row of rows) {
    const title = cleanChatGptTitle(row?.title || '')
    if (!title) continue
    const conversationId = String(row?.conversation_id || row?.id || chatgptTitleKey(title)).slice(0, 80)
    conversations.push({
      conversationId,
      title: title.slice(0, 240),
      titleKey: chatgptTitleKey(title),
      updatedAt: Number(row?.update_time || row?.create_time || 0) || null,
      messages: visibleChatGptMessages(row),
    })
  }
  return conversations
}

export async function importChatGptConversations(pool, payload) {
  const conversations = readChatGptExport(payload)
  let imported = 0
  let messages = 0
  for (const conversation of conversations) {
    await pool.query(
      `INSERT INTO chatgpt_imported_conversations (conversation_id, title, title_key, updated_at_unix)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         title_key = VALUES(title_key),
         updated_at_unix = VALUES(updated_at_unix),
         imported_at = CURRENT_TIMESTAMP`,
      [conversation.conversationId, conversation.title, conversation.titleKey, conversation.updatedAt],
    )
    await pool.query('DELETE FROM chatgpt_imported_messages WHERE conversation_id = ?', [conversation.conversationId])
    for (const message of conversation.messages) {
      await pool.query(
        `INSERT INTO chatgpt_imported_messages (conversation_id, role, text, parts_json)
         VALUES (?, ?, ?, ?)`,
        [conversation.conversationId, message.role, message.text, JSON.stringify(message.parts || [])],
      )
      messages += 1
    }
    imported += 1
  }
  return { imported, messages, titles: conversations.map((row) => row.title) }
}

export async function importChatGptExportFile(pool, filePath = chatgptExportPath()) {
  if (!filePath || !fs.existsSync(filePath)) return { imported: 0, messages: 0, titles: [], skipped: true }
  const payload = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  return importChatGptConversations(pool, payload)
}

export async function listImportedChatGptThreads(pool, limit = 40) {
  const take = Math.max(1, Math.min(300, Number(limit) || 40))
  const [rows] = await pool.query(
    `SELECT conversation_id, title, title_key, updated_at_unix, imported_at
     FROM chatgpt_imported_conversations
     ORDER BY COALESCE(updated_at_unix, 0) DESC, title ASC
     LIMIT ?`,
    [take],
  )
  return rows
}

export async function searchImportedChatGptThreads(pool, query = '', limit = 200) {
  const take = Math.max(1, Math.min(300, Number(limit) || 200))
  const needle = chatgptTitleKey(query)
  if (!needle) return listImportedChatGptThreads(pool, take)
  const [rows] = await pool.query(
    `SELECT conversation_id, title, title_key, updated_at_unix, imported_at
     FROM chatgpt_imported_conversations
     WHERE title_key LIKE ?
     ORDER BY COALESCE(updated_at_unix, 0) DESC, title ASC
     LIMIT ?`,
    [`%${needle}%`, take],
  )
  return rows
}

export async function countImportedChatGptThreads(pool) {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM chatgpt_imported_conversations')
  return Number(rows[0]?.n || 0)
}

function parseParts(value, fallbackText) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) return parsed
    } catch {
      // Keep the stored text when parts were not saved yet.
    }
  }
  return fallbackText ? [{ type: 'text', text: fallbackText }] : []
}

export async function listImportedChatGptMessages(pool, conversationId) {
  return messagesForConversation(pool, conversationId)
}

async function messagesForConversation(pool, conversationId) {
  const [rows] = await pool.query(
    `SELECT role, text, parts_json
     FROM chatgpt_imported_messages
     WHERE conversation_id = ?
     ORDER BY id ASC`,
    [conversationId],
  )
  return rows.map((row) => {
    const text = String(row.text || '')
    return {
      role: row.role === 'assistant' ? 'assistant' : 'user',
      text,
      parts: parseParts(row.parts_json, text),
    }
  })
}

export async function importChatGptAsset(pool, asset) {
  const assetId = chatgptAssetId(asset?.assetId || asset?.asset_id)
  const bytes = Buffer.isBuffer(asset?.bytes)
    ? asset.bytes
    : Buffer.from(String(asset?.data || ''), asset?.encoding === 'base64' ? 'base64' : 'base64')
  if (!assetId || !bytes.length) {
    throw new Error('ChatGPT image asset is missing.')
  }
  const mime = String(asset?.mime || sniffImageMime(bytes) || 'application/octet-stream').slice(0, 80)
  const filename = String(asset?.filename || `${assetId}.dat`).slice(0, 240)
  await pool.query(
    `INSERT INTO chatgpt_imported_assets (asset_id, mime, filename, bytes)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       mime = VALUES(mime),
       filename = VALUES(filename),
       bytes = VALUES(bytes),
       imported_at = CURRENT_TIMESTAMP`,
    [assetId, mime, filename, bytes],
  )
  return { assetId, mime, bytes: bytes.length }
}

export async function loadChatGptAsset(pool, assetId) {
  const id = chatgptAssetId(assetId)
  if (!id) return null
  const [rows] = await pool.query(
    `SELECT asset_id, mime, filename, bytes
     FROM chatgpt_imported_assets
     WHERE asset_id = ?
     LIMIT 1`,
    [id],
  )
  if (!rows[0]) return null
  return {
    assetId: rows[0].asset_id,
    mime: rows[0].mime,
    filename: rows[0].filename,
    bytes: Buffer.from(rows[0].bytes || []),
  }
}

export async function getImportedChatGptThread(pool, idOrTitle) {
  const id = String(idOrTitle || '').trim()
  if (!id) return null
  const [rows] = await pool.query(
    `SELECT conversation_id, title, title_key
     FROM chatgpt_imported_conversations
     WHERE conversation_id = ?
     LIMIT 1`,
    [id],
  )
  if (rows[0]) {
    return {
      conversationId: rows[0].conversation_id,
      title: rows[0].title,
      titleKey: rows[0].title_key,
      messages: await messagesForConversation(pool, rows[0].conversation_id),
    }
  }
  return findImportedChatGptThread(pool, id)
}

export async function findImportedChatGptThread(pool, name) {
  const title = cleanChatGptTitle(name)
  const titleKey = chatgptTitleKey(title)
  if (!titleKey) return null
  const [exact] = await pool.query(
    `SELECT conversation_id, title, title_key
     FROM chatgpt_imported_conversations
     WHERE title_key = ?
     ORDER BY COALESCE(updated_at_unix, 0) DESC
     LIMIT 1`,
    [titleKey],
  )
  let row = exact[0] || null
  if (!row) {
    const [partial] = await pool.query(
      `SELECT conversation_id, title, title_key
       FROM chatgpt_imported_conversations
       WHERE title_key LIKE ?
       ORDER BY COALESCE(updated_at_unix, 0) DESC
       LIMIT 6`,
      [`%${titleKey}%`],
    )
    if (partial.length > 1) {
      return { ambiguous: partial.map((item) => item.title) }
    }
    row = partial[0] || null
  }
  if (!row) return null
  return {
    conversationId: row.conversation_id,
    title: row.title,
    titleKey: row.title_key,
    messages: await messagesForConversation(pool, row.conversation_id),
  }
}
