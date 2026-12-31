/** Read a ChatGPT data export so WhatsApp can continue a chatgpt.com thread by title. */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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

export function chatgptMessageText(content) {
  if (!content || typeof content !== 'object') return ''
  if (typeof content.text === 'string' && content.text.trim()) return content.text.trim()
  const parts = Array.isArray(content.parts) ? content.parts : []
  return parts.map(partText).filter((text) => String(text || '').trim()).join('\n\n').trim()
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
    const text = chatgptMessageText(message.content)
    if (!text) continue
    messages.push({ role, text: text.slice(0, 8000) })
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
        `INSERT INTO chatgpt_imported_messages (conversation_id, role, text)
         VALUES (?, ?, ?)`,
        [conversation.conversationId, message.role, message.text],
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
  const take = Math.max(1, Math.min(80, Number(limit) || 40))
  const [rows] = await pool.query(
    `SELECT conversation_id, title, title_key, updated_at_unix, imported_at
     FROM chatgpt_imported_conversations
     ORDER BY COALESCE(updated_at_unix, 0) DESC, title ASC
     LIMIT ?`,
    [take],
  )
  return rows
}

export async function countImportedChatGptThreads(pool) {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM chatgpt_imported_conversations')
  return Number(rows[0]?.n || 0)
}

async function messagesForConversation(pool, conversationId) {
  const [rows] = await pool.query(
    `SELECT role, text
     FROM chatgpt_imported_messages
     WHERE conversation_id = ?
     ORDER BY id ASC`,
    [conversationId],
  )
  return rows.map((row) => ({
    role: row.role === 'assistant' ? 'assistant' : 'user',
    text: String(row.text || ''),
  }))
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
