/** Named WhatsApp threads. Load continues that chat history and prompt without opening ChatGPT. */

import {
  countImportedChatGptThreads,
  findImportedChatGptThread,
  listImportedChatGptThreads,
  loadChatGptAsset,
} from './chatgpt-export.js'
import {
  plainChatGptMessage,
  renderChatGptVisual,
  splitChatGptVisualBlocks,
  whatsAppReadyImage,
} from './chatgpt-visual.js'

const THREAD_COMMAND = /^(?:\d+\.\s*)?(load|release|show)\s+thread(?:\s+(.+))?$/i

export function cleanThreadText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

export function threadNameKey(name) {
  return cleanThreadText(name).toLowerCase().slice(0, 120)
}

export function readWhatsAppThreadCommand(text) {
  const raw = cleanThreadText(text).replace(/[.!?]+$/g, '')
  const match = raw.match(THREAD_COMMAND)
  if (!match) return null
  const name = cleanThreadText(match[2] || '').replace(/^["']|["']$/g, '').trim()
  return {
    action: match[1].toLowerCase(),
    name,
    nameKey: threadNameKey(name),
  }
}

export function whatsAppThreadUsage() {
  return [
    'Send one of these:',
    'Load thread sales plan',
    'Show thread sales plan',
    'Release thread sales plan',
  ].join('\n')
}

function senderKey(sender) {
  return String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80) || 'whatsapp'
}

export async function activeWhatsAppNamedThread(pool, sender) {
  const clean = senderKey(sender)
  const [rows] = await pool.query(
    `SELECT t.sender, t.name_key, t.name, t.prompt, t.source
     FROM whatsapp_active_threads a
     INNER JOIN whatsapp_named_threads t
       ON t.sender = a.sender AND t.name_key = a.name_key
     WHERE a.sender = ?
     LIMIT 1`,
    [clean],
  )
  return rows[0] || null
}

function mapNamedThreadMessage(row) {
  return {
    role: row.role === 'assistant' ? 'assistant' : 'user',
    text: String(row.text || ''),
    createdAt: row.created_at,
  }
}

export async function listAllWhatsAppNamedThreadMessages(pool, sender, nameKey) {
  const [rows] = await pool.query(
    `SELECT role, text, created_at
     FROM whatsapp_named_thread_messages
     WHERE sender = ? AND name_key = ?
     ORDER BY id ASC`,
    [senderKey(sender), threadNameKey(nameKey)],
  )
  return rows.map(mapNamedThreadMessage)
}

export async function listWhatsAppNamedThreadMessages(pool, sender, nameKey, limit = 40) {
  const take = Math.max(1, Math.min(80, Number(limit) || 40))
  const [rows] = await pool.query(
    `SELECT role, text, created_at
     FROM (
       SELECT role, text, created_at, id
       FROM whatsapp_named_thread_messages
       WHERE sender = ? AND name_key = ?
       ORDER BY id DESC
       LIMIT ?
     ) recent
     ORDER BY id ASC`,
    [senderKey(sender), threadNameKey(nameKey), take],
  )
  return rows.map(mapNamedThreadMessage)
}

export async function appendWhatsAppNamedThreadMessage(pool, sender, nameKey, role, text) {
  const body = String(text || '').trim()
  if (!body) return
  await pool.query(
    `INSERT INTO whatsapp_named_thread_messages (sender, name_key, role, text)
     VALUES (?, ?, ?, ?)`,
    [senderKey(sender), threadNameKey(nameKey), role === 'assistant' ? 'assistant' : 'user', body],
  )
  await pool.query(
    `UPDATE whatsapp_named_threads
     SET updated_at = CURRENT_TIMESTAMP
     WHERE sender = ? AND name_key = ?`,
    [senderKey(sender), threadNameKey(nameKey)],
  )
}

export async function recordActiveWhatsAppThreadTurn(pool, sender, question, reply) {
  const active = await activeWhatsAppNamedThread(pool, sender)
  if (!active) return null
  if (question) await appendWhatsAppNamedThreadMessage(pool, sender, active.name_key, 'user', question)
  if (reply) await appendWhatsAppNamedThreadMessage(pool, sender, active.name_key, 'assistant', reply)
  return active
}

export function whatsAppAgentThreadId(sender, active) {
  const clean = senderKey(sender)
  if (!active?.name_key) return `whatsapp:${clean}`
  return `whatsapp:${clean}:thread:${active.name_key}`
}

async function listNamedThreads(pool, sender) {
  const [rows] = await pool.query(
    `SELECT name, name_key, updated_at
     FROM whatsapp_named_threads
     WHERE sender = ?
     ORDER BY updated_at DESC
     LIMIT 20`,
    [senderKey(sender)],
  )
  return rows
}

async function findWorkbenchChat(pool, name) {
  const title = cleanThreadText(name)
  if (!title) return null
  const [rows] = await pool.query(
    `SELECT id, title, agent_slug
     FROM ai_conversations
     WHERE temporary = 0 AND archived = 0 AND LOWER(title) = LOWER(?)
     ORDER BY updated_at DESC
     LIMIT 1`,
    [title],
  )
  if (!rows[0]) return null
  const [messages] = await pool.query(
    `SELECT role, text
     FROM ai_messages
     WHERE conversation_id = ?
     ORDER BY created_at, id`,
    [rows[0].id],
  )
  return {
    title: rows[0].title,
    agentSlug: rows[0].agent_slug || 'general',
    messages: messages
      .filter((row) => String(row.text || '').trim())
      .map((row) => ({
        role: row.role === 'assistant' ? 'assistant' : 'user',
        text: String(row.text || '').trim(),
      })),
  }
}

async function replaceNamedThreadMessages(pool, sender, nameKey, messages) {
  await pool.query(
    'DELETE FROM whatsapp_named_thread_messages WHERE sender = ? AND name_key = ?',
    [senderKey(sender), threadNameKey(nameKey)],
  )
  for (const message of messages) {
    await appendWhatsAppNamedThreadMessage(pool, sender, nameKey, message.role, message.text)
  }
}

async function ensureNamedThread(pool, sender, name) {
  const cleanSender = senderKey(sender)
  const chatgpt = await findImportedChatGptThread(pool, name)
  if (chatgpt?.ambiguous) return { ambiguous: chatgpt.ambiguous }
  const display = cleanThreadText(chatgpt?.title || name).slice(0, 120)
  const nameKey = threadNameKey(display)
  const [existing] = await pool.query(
    `SELECT sender, name_key, name, prompt, source
     FROM whatsapp_named_threads
     WHERE sender = ? AND name_key = ?
     LIMIT 1`,
    [cleanSender, nameKey],
  )

  if (chatgpt) {
    const prompt = `Continue the ChatGPT chat "${chatgpt.title}". Keep the earlier decisions, facts, and unfinished work from that chat.`
    if (!existing[0]) {
      await pool.query(
        `INSERT INTO whatsapp_named_threads (sender, name_key, name, prompt, source)
         VALUES (?, ?, ?, ?, 'chatgpt')`,
        [cleanSender, nameKey, display, prompt],
      )
      await replaceNamedThreadMessages(pool, cleanSender, nameKey, chatgpt.messages.map(plainNamedMessage))
      return {
        thread: { sender: cleanSender, name_key: nameKey, name: display, prompt, source: 'chatgpt' },
        created: true,
        imported: chatgpt.messages.length,
      }
    }
    const stored = await listAllWhatsAppNamedThreadMessages(pool, cleanSender, nameKey)
    const imported = chatgpt.messages
    const prefixMatches = existing[0].source === 'chatgpt' && imported.every((message, index) => (
      stored[index]?.role === message.role && stored[index]?.text === plainNamedMessage(message).text
    ))
    if (!prefixMatches || stored.length < imported.length) {
      const extras = existing[0].source === 'chatgpt' && stored.length > imported.length
        ? stored.slice(imported.length)
        : existing[0].source === 'chatgpt'
          ? []
          : stored
      await pool.query(
        `UPDATE whatsapp_named_threads
         SET name = ?, prompt = ?, source = 'chatgpt'
         WHERE sender = ? AND name_key = ?`,
        [display, prompt, cleanSender, nameKey],
      )
      await replaceNamedThreadMessages(pool, cleanSender, nameKey, [...imported.map(plainNamedMessage), ...extras])
      return {
        thread: { sender: cleanSender, name_key: nameKey, name: display, prompt, source: 'chatgpt' },
        created: false,
        imported: imported.length,
      }
    }
    return { thread: existing[0], created: false, imported: 0 }
  }

  if (existing[0]) return { thread: existing[0], created: false, imported: 0 }

  const workbench = await findWorkbenchChat(pool, display)
  const prompt = workbench
    ? `Continue the saved PBMP chat "${workbench.title}". Keep the earlier decisions, facts, and unfinished work from that chat.`
    : ''
  await pool.query(
    `INSERT INTO whatsapp_named_threads (sender, name_key, name, prompt, source)
     VALUES (?, ?, ?, ?, ?)`,
    [cleanSender, nameKey, display, prompt, workbench ? 'workbench' : 'whatsapp'],
  )
  let imported = 0
  for (const message of workbench?.messages || []) {
    await appendWhatsAppNamedThreadMessage(pool, cleanSender, nameKey, message.role, message.text)
    imported += 1
  }
  return {
    thread: {
      sender: cleanSender,
      name_key: nameKey,
      name: display,
      prompt,
      source: workbench ? 'workbench' : 'whatsapp',
    },
    created: true,
    imported,
    chatgptImported: await countImportedChatGptThreads(pool),
  }
}

function plainNamedMessage(message) {
  return {
    role: message?.role === 'assistant' ? 'assistant' : 'user',
    text: plainChatGptMessage(message) || String(message?.text || '').trim(),
  }
}

export function formatThreadHistory(messages) {
  if (!messages.length) return 'No messages are stored in this thread yet.'
  return messages
    .map((row, index) => `${index + 1}. ${row.role === 'assistant' ? 'PBMP' : 'You'}: ${plainChatGptMessage(row) || row.text}`)
    .join('\n\n')
}

function threadReply(text, parts = null) {
  const body = String(text || '').trim()
  return {
    text: body,
    parts: Array.isArray(parts) && parts.length ? parts : [{ type: 'text', text: body }],
  }
}

async function visualPartsForText(text) {
  const blocks = splitChatGptVisualBlocks(text)
  const parts = []
  for (const block of blocks) {
    if (block.type === 'text') {
      parts.push({ type: 'text', text: block.text })
      continue
    }
    try {
      const bytes = await renderChatGptVisual(block)
      parts.push({
        type: 'image',
        bytes,
        mime: 'image/png',
        caption: block.type === 'table' ? 'Table' : (block.title || 'Diagram'),
      })
    } catch {
      parts.push({
        type: 'text',
        text: block.type === 'table'
          ? [block.headers.join(' | '), ...block.rows.map((row) => row.join(' | '))].join('\n')
          : [block.title, block.subtitle, ...(block.items || []).map((item) => `${item.title}${item.body ? ` — ${item.body}` : ''}`)].filter(Boolean).join('\n'),
      })
    }
  }
  return parts
}

async function partsForChatGptMessage(pool, message, index) {
  const parts = [{ type: 'text', text: `${index + 1}. ${message.role === 'assistant' ? 'PBMP' : 'You'}:` }]
  const source = Array.isArray(message.parts) && message.parts.length
    ? message.parts
    : [{ type: 'text', text: message.text }]
  for (const part of source) {
    if (part?.type === 'image') {
      const asset = await loadChatGptAsset(pool, part.assetId)
      if (!asset?.bytes?.length) {
        parts.push({ type: 'text', text: '[ChatGPT image is in this thread, but the image file is not imported yet.]' })
        continue
      }
      const ready = await whatsAppReadyImage(asset.bytes, asset.mime)
      if (!ready.ok) {
        parts.push({ type: 'text', text: '[ChatGPT image could not be prepared for WhatsApp.]' })
        continue
      }
      parts.push({
        type: 'image',
        bytes: ready.bytes,
        mime: ready.mime,
        caption: asset.filename || 'ChatGPT image',
      })
      continue
    }
    parts.push(...await visualPartsForText(part?.text || ''))
  }
  return parts
}

async function richChatGptThreadReply(pool, chatgpt, headerLines) {
  const parts = [{ type: 'text', text: headerLines.join('\n') }]
  for (const [index, message] of chatgpt.messages.entries()) {
    parts.push(...await partsForChatGptMessage(pool, message, index))
  }
  const text = [
    ...headerLines,
    '',
    formatThreadHistory(chatgpt.messages),
  ].join('\n')
  return threadReply(text, parts)
}

export const THREAD_CONTEXT_LIMITS = { maxMessages: 200, maxChars: 180000 }

export function threadHistoryWindow(messages, { maxMessages = THREAD_CONTEXT_LIMITS.maxMessages, maxChars = THREAD_CONTEXT_LIMITS.maxChars } = {}) {
  const rows = Array.isArray(messages) ? messages : []
  if (!rows.length) return []
  const totalChars = rows.reduce((sum, row) => sum + String(row.text || '').length, 0)
  if (rows.length <= maxMessages && totalChars <= maxChars) return rows

  const startBudget = Math.ceil(maxMessages / 2)
  const endBudget = Math.floor(maxMessages / 2)
  const startChars = Math.ceil(maxChars / 2)
  const endChars = Math.floor(maxChars / 2)
  const start = []
  let usedStart = 0
  for (const row of rows) {
    const text = String(row.text || '')
    if (start.length >= startBudget) break
    if (start.length && usedStart + text.length > startChars) break
    start.push(row)
    usedStart += text.length
  }
  const end = []
  let usedEnd = 0
  for (let index = rows.length - 1; index >= start.length; index -= 1) {
    const row = rows[index]
    const text = String(row.text || '')
    if (end.length >= endBudget) break
    if (end.length && usedEnd + text.length > endChars) break
    end.push(row)
    usedEnd += text.length
  }
  end.reverse()
  if (start.length + end.length >= rows.length) return rows
  return [
    ...start,
    { role: 'assistant', text: 'Middle of the thread is omitted here. The opening prompt and the latest messages are kept.' },
    ...end,
  ]
}

async function threadSummary(pool, sender, thread, { loaded = false } = {}) {
  const messages = await listAllWhatsAppNamedThreadMessages(pool, sender, thread.name_key)
  const lines = [
    `${loaded ? 'Thread loaded' : 'Thread'}: ${thread.name}`,
    `Messages: ${messages.length}`,
    'History starts from the first prompt.',
  ]
  if (thread.prompt) lines.push(`Prompt: ${thread.prompt}`)
  lines.push('', formatThreadHistory(messages))
  return lines.join('\n')
}

export async function runWhatsAppThreadCommand(pool, sender, text) {
  const command = readWhatsAppThreadCommand(text)
  if (!command) return null
  if (!command.name) {
    const threads = await listNamedThreads(pool, sender)
    const names = threads.map((row) => row.name)
    const chatgpt = await listImportedChatGptThreads(pool, 12)
    const chatgptNames = chatgpt.map((row) => row.title)
    return threadReply([
      command.action === 'load' ? 'Send Load thread and the thread name.' : `Send ${command.action === 'show' ? 'Show' : 'Release'} thread and the thread name.`,
      names.length ? `Saved threads: ${names.join(', ')}` : 'No named threads are saved for this WhatsApp chat yet.',
      chatgptNames.length ? `ChatGPT threads: ${chatgptNames.join(', ')}` : 'No ChatGPT account threads are imported yet.',
      whatsAppThreadUsage(),
    ].join('\n'))
  }

  if (command.action === 'show') {
    const chatgpt = await findImportedChatGptThread(pool, command.name)
    if (chatgpt?.ambiguous) {
      return threadReply(`Several ChatGPT threads match "${command.name}": ${chatgpt.ambiguous.join(', ')}. Send the full thread name.`)
    }
    const lookupKey = threadNameKey(chatgpt?.title || command.name)
    const [rows] = await pool.query(
      `SELECT name, name_key, prompt, source
       FROM whatsapp_named_threads
       WHERE sender = ? AND name_key = ?
       LIMIT 1`,
      [senderKey(sender), lookupKey],
    )
    if (!rows[0]) {
      if (chatgpt) {
        return richChatGptThreadReply(pool, chatgpt, [
          `ChatGPT thread: ${chatgpt.title}`,
          `Messages: ${chatgpt.messages.length}`,
          'History starts from the first prompt.',
          'Send Load thread ' + chatgpt.title + ' to continue this chat on WhatsApp.',
        ])
      }
      const workbench = await findWorkbenchChat(pool, command.name)
      if (!workbench) {
        const imported = await countImportedChatGptThreads(pool)
        if (!imported) {
          return threadReply(`No thread named "${command.name}" is saved yet. Import ChatGPT conversations.json in PBMP Workbench, then send Load thread ${command.name}.`)
        }
        return threadReply(`No thread named "${command.name}" is saved for this WhatsApp chat.`)
      }
      return threadReply([
        `Saved PBMP chat: ${workbench.title}`,
        `Messages: ${workbench.messages.length}`,
        'History starts from the first prompt.',
        'Send Load thread ' + workbench.title + ' to continue this chat on WhatsApp.',
        '',
        formatThreadHistory(workbench.messages),
      ].join('\n'))
    }
    if (chatgpt && rows[0].source === 'chatgpt') {
      const active = await activeWhatsAppNamedThread(pool, sender)
      return richChatGptThreadReply(pool, chatgpt, [
        `${active?.name_key === rows[0].name_key ? 'Thread loaded' : 'Thread'}: ${chatgpt.title}`,
        `Messages: ${chatgpt.messages.length}`,
        'History starts from the first prompt.',
      ])
    }
    const active = await activeWhatsAppNamedThread(pool, sender)
    return threadReply(await threadSummary(pool, sender, rows[0], { loaded: active?.name_key === rows[0].name_key }))
  }

  if (command.action === 'release') {
    const active = await activeWhatsAppNamedThread(pool, sender)
    if (!active) return threadReply('No thread is loaded on this WhatsApp chat.')
    if (active.name_key !== command.nameKey) {
      return threadReply(`The loaded thread is "${active.name}". Send Release thread ${active.name} to stop it.`)
    }
    await pool.query('DELETE FROM whatsapp_active_threads WHERE sender = ?', [senderKey(sender)])
    return threadReply(`Thread released: ${active.name}\nWhatsApp is back on the normal chat.`)
  }

  const ensured = await ensureNamedThread(pool, sender, command.name)
  if (ensured.ambiguous) {
    return threadReply(`Several ChatGPT threads match "${command.name}": ${ensured.ambiguous.join(', ')}. Send the full thread name.`)
  }
  await pool.query(
    `INSERT INTO whatsapp_active_threads (sender, name_key)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE name_key = VALUES(name_key), loaded_at = CURRENT_TIMESTAMP`,
    [senderKey(sender), ensured.thread.name_key],
  )
  const intro = ensured.created && !ensured.imported
    ? (ensured.chatgptImported
      ? 'This thread is new. The next message will continue from here.'
      : 'This thread is new. ChatGPT account history is not imported yet, so earlier chatgpt.com messages are not in this thread.')
    : 'The next message will continue this thread history and prompt.'
  const chatgpt = await findImportedChatGptThread(pool, ensured.thread.name)
  if (chatgpt && !chatgpt.ambiguous && ensured.thread.source === 'chatgpt') {
    const reply = await richChatGptThreadReply(pool, chatgpt, [
      `Thread loaded: ${chatgpt.title}`,
      `Messages: ${chatgpt.messages.length}`,
      'History starts from the first prompt.',
      ensured.thread.prompt ? `Prompt: ${ensured.thread.prompt}` : '',
    ].filter(Boolean))
    reply.parts.push({ type: 'text', text: `${intro}\nSend Release thread ${ensured.thread.name} to stop.` })
    reply.text = `${reply.text}\n\n${intro}\nSend Release thread ${ensured.thread.name} to stop.`
    return reply
  }
  const summary = await threadSummary(pool, sender, ensured.thread, { loaded: true })
  return threadReply(`${summary}\n\n${intro}\nSend Release thread ${ensured.thread.name} to stop.`)
}

export function loadedThreadSystemPrompt(thread) {
  const lines = [
    'You are ChatGPT on the common OpenAI account, reached through a PBMP WhatsApp thread.',
    `The loaded thread is "${thread?.name || 'thread'}".`,
    'Continue this thread. Use the earlier messages and the thread prompt.',
    'Answer the latest user message. Keep the reply suitable for WhatsApp.',
    'If later messages update an earlier decision, follow the later update.',
    'If the thread discusses more than one server or ownership arrangement, keep those distinctions.',
    'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
    'Write the reply in the order it should be sent.',
    'When an image belongs in the reply, put that image on its own line as GENERATE_IMAGE: followed by a detailed image prompt.',
    'Do not invent stored PBMP business figures.',
  ]
  if (thread?.prompt) lines.push(`Thread prompt: ${thread.prompt}`)
  return lines.join(' ')
}
