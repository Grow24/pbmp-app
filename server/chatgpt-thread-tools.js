/** Specialised ChatGPT thread tools. Workbench coordinates; these tools do one job each. */

import { randomUUID } from 'node:crypto'
import {
  getImportedChatGptThread,
  loadChatGptAsset,
  searchImportedChatGptThreads,
} from './chatgpt-export.js'
import { readableChatGptText } from './chatgpt-visual.js'
import { THREAD_CONTEXT_LIMITS, threadHistoryWindow } from './whatsapp-thread.js'

export function chatgptAssetUrl(assetId) {
  const id = String(assetId || '').trim()
  return id ? `/api/chatgpt/assets/${encodeURIComponent(id)}` : ''
}

export async function searchChatGptThreads(pool, query = '', limit = 200) {
  const rows = await searchImportedChatGptThreads(pool, query, limit)
  return rows.map((row) => ({
    id: row.conversation_id,
    title: row.title,
    updatedAtUnix: row.updated_at_unix || null,
  }))
}

export async function getChatGptThread(pool, idOrTitle) {
  const thread = await getImportedChatGptThread(pool, idOrTitle)
  if (!thread || thread.ambiguous) return thread
  return {
    id: thread.conversationId,
    title: thread.title,
    messages: thread.messages,
  }
}

export async function getChatGptThreadAsset(pool, assetId) {
  return loadChatGptAsset(pool, assetId)
}

export function renderChatGptThread(messages = []) {
  return (Array.isArray(messages) ? messages : []).map((message, index) => {
    const parts = Array.isArray(message.parts) ? message.parts : []
    const images = parts
      .filter((part) => part?.type === 'image' && part.assetId)
      .map((part) => ({
        assetId: part.assetId,
        name: part.assetId,
        url: chatgptAssetUrl(part.assetId),
      }))
    const text = readableChatGptText(String(message.text || '')).trim()
    return {
      id: message.id || `imported-${index + 1}`,
      role: message.role === 'assistant' ? 'assistant' : 'user',
      text: text || (images.length ? 'Image' : ''),
      imageName: images[0]?.name || null,
      imageData: images[0]?.url || null,
      images,
    }
  })
}

export function buildThreadContext(messages = [], { maxMessages = THREAD_CONTEXT_LIMITS.maxMessages, maxChars = THREAD_CONTEXT_LIMITS.maxChars } = {}) {
  const rows = (Array.isArray(messages) ? messages : [])
    .filter((item) => item.role === 'user' || item.role === 'assistant')
    .filter((item) => !isUnreachableModelReply(item.text))
    .map((item) => {
      const imageNote = item.imageName || item.imageData || (Array.isArray(item.images) && item.images.length)
        ? ' [Image attached]'
        : ''
      return {
        role: item.role,
        text: `${readableChatGptText(String(item.text || '')).trim()}${imageNote}`.trim(),
      }
    })
    .filter((item) => item.text)
  return threadHistoryWindow(rows, { maxMessages, maxChars }).map((item) => ({
    role: item.role === 'assistant' ? 'assistant' : 'user',
    text: String(item.text || ''),
  }))
}

export function isUnreachableModelReply(text) {
  return String(text || '').startsWith('I could not reach the configured model')
}

export function chatGptThreadSystemPrompt(thread) {
  return [
    `You are continuing the imported ChatGPT thread "${thread?.title || 'thread'}".`,
    'Use the earlier messages, decisions, and unfinished work from this thread.',
    'Answer the latest user message from that thread context.',
    'If the thread does not contain a fact, say so. Do not invent earlier decisions.',
    'If later messages update an earlier decision, follow the later update.',
    'If the thread discusses more than one server or ownership arrangement, keep those distinctions.',
    'Keep the reply suitable for the PBMP Workbench chat.',
    'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
  ].join(' ')
}

export async function findChatGptLinkByWorkbench(pool, workbenchConversationId) {
  const id = String(workbenchConversationId || '').trim()
  if (!id) return null
  const [rows] = await pool.query(
    `SELECT chatgpt_conversation_id, workbench_conversation_id, title
     FROM chatgpt_workbench_threads
     WHERE workbench_conversation_id = ?
     LIMIT 1`,
    [id],
  )
  if (!rows[0]) return null
  return {
    chatgptConversationId: rows[0].chatgpt_conversation_id,
    workbenchConversationId: rows[0].workbench_conversation_id,
    title: rows[0].title,
  }
}

export async function findChatGptLinkByThread(pool, chatgptConversationId) {
  const id = String(chatgptConversationId || '').trim()
  if (!id) return null
  const [rows] = await pool.query(
    `SELECT chatgpt_conversation_id, workbench_conversation_id, title
     FROM chatgpt_workbench_threads
     WHERE chatgpt_conversation_id = ?
     LIMIT 1`,
    [id],
  )
  if (!rows[0]) return null
  return {
    chatgptConversationId: rows[0].chatgpt_conversation_id,
    workbenchConversationId: rows[0].workbench_conversation_id,
    title: rows[0].title,
  }
}

export async function listChatGptLinks(pool) {
  const [rows] = await pool.query(
    `SELECT chatgpt_conversation_id, workbench_conversation_id, title
     FROM chatgpt_workbench_threads`,
  )
  return rows.map((row) => ({
    chatgptConversationId: row.chatgpt_conversation_id,
    workbenchConversationId: row.workbench_conversation_id,
    title: row.title,
  }))
}

async function workbenchConversationExists(pool, conversationId) {
  const [rows] = await pool.query('SELECT id FROM ai_conversations WHERE id = ? LIMIT 1', [conversationId])
  return Boolean(rows[0])
}

async function copyRenderedMessages(pool, conversationId, rendered) {
  for (const message of rendered) {
    await pool.query(
      `INSERT INTO ai_messages (id, conversation_id, role, text, image_name, image_data, images_json)
       VALUES (?,?,?,?,?,?,?)`,
      [
        randomUUID(),
        conversationId,
        message.role,
        message.text,
        message.imageName,
        message.imageData,
        message.images?.length ? JSON.stringify(message.images) : null,
      ],
    )
  }
}

export async function openChatGptThread(pool, {
  threadId,
  projectId,
  canvasSlug = '',
  tabSlug = '',
  subtabSlug = '',
  agentSlug = 'general',
} = {}) {
  const thread = await getChatGptThread(pool, threadId)
  if (!thread) {
    const error = new Error('ChatGPT thread was not found')
    error.status = 404
    throw error
  }
  if (thread.ambiguous) {
    const error = new Error(`Several ChatGPT threads match: ${thread.ambiguous.join(', ')}`)
    error.status = 409
    error.ambiguous = thread.ambiguous
    throw error
  }
  if (!projectId) {
    const error = new Error('projectId is required')
    error.status = 400
    throw error
  }

  const existing = await findChatGptLinkByThread(pool, thread.id)
  if (existing && await workbenchConversationExists(pool, existing.workbenchConversationId)) {
    return {
      threadId: thread.id,
      title: thread.title,
      conversationId: existing.workbenchConversationId,
      created: false,
    }
  }

  const conversationId = randomUUID()
  await pool.query(
    `INSERT INTO ai_conversations (id, project_id, canvas_slug, tab_slug, subtab_slug, agent_slug, title, temporary)
     VALUES (?,?,?,?,?,?,?,0)`,
    [conversationId, projectId, canvasSlug || '', tabSlug || '', subtabSlug || '', agentSlug || 'general', thread.title.slice(0, 255)],
  )
  await copyRenderedMessages(pool, conversationId, renderChatGptThread(thread.messages))
  await pool.query(
    `INSERT INTO chatgpt_workbench_threads (chatgpt_conversation_id, workbench_conversation_id, title)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       workbench_conversation_id = VALUES(workbench_conversation_id),
       title = VALUES(title),
       opened_at = CURRENT_TIMESTAMP`,
    [thread.id, conversationId, thread.title],
  )
  return {
    threadId: thread.id,
    title: thread.title,
    conversationId,
    created: true,
  }
}

export async function saveChatGptThreadTurn(pool, { threadId, role, text, parts } = {}) {
  const thread = await getChatGptThread(pool, threadId)
  if (!thread || thread.ambiguous) {
    const error = new Error('ChatGPT thread was not found')
    error.status = 404
    throw error
  }
  const cleanRole = role === 'assistant' ? 'assistant' : 'user'
  const cleanText = String(text || '').trim()
  if (!cleanText) return { saved: false }
  const payload = Array.isArray(parts) && parts.length ? parts : [{ type: 'text', text: cleanText }]
  await pool.query(
    `INSERT INTO chatgpt_imported_messages (conversation_id, role, text, parts_json)
     VALUES (?, ?, ?, ?)`,
    [thread.id, cleanRole, cleanText, JSON.stringify(payload)],
  )
  return { saved: true, threadId: thread.id, role: cleanRole }
}
