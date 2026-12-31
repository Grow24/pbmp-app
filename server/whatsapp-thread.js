/** Named WhatsApp threads. Load continues that chat history and prompt without opening ChatGPT. */

import {
  countImportedChatGptThreads,
  findImportedChatGptThread,
  listImportedChatGptThreads,
} from './chatgpt-export.js'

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

function clip(text, limit = 4000) {
  const value = String(text || '').trim()
  if (value.length <= limit) return value
  return `${value.slice(0, limit - 20).trim()}\n...`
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
  return rows.map((row) => ({
    role: row.role === 'assistant' ? 'assistant' : 'user',
    text: String(row.text || ''),
    createdAt: row.created_at,
  }))
}

export async function appendWhatsAppNamedThreadMessage(pool, sender, nameKey, role, text) {
  const body = String(text || '').trim().slice(0, 8000)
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

async function namedThreadMessageCount(pool, sender, nameKey) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n
     FROM whatsapp_named_thread_messages
     WHERE sender = ? AND name_key = ?`,
    [senderKey(sender), threadNameKey(nameKey)],
  )
  return Number(rows[0]?.n || 0)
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
      await replaceNamedThreadMessages(pool, cleanSender, nameKey, chatgpt.messages)
      return {
        thread: { sender: cleanSender, name_key: nameKey, name: display, prompt, source: 'chatgpt' },
        created: true,
        imported: chatgpt.messages.length,
      }
    }
    const stored = await namedThreadMessageCount(pool, cleanSender, nameKey)
    if (existing[0].source !== 'chatgpt' || stored === 0) {
      await pool.query(
        `UPDATE whatsapp_named_threads
         SET name = ?, prompt = ?, source = 'chatgpt'
         WHERE sender = ? AND name_key = ?`,
        [display, prompt, cleanSender, nameKey],
      )
      if (stored === 0) await replaceNamedThreadMessages(pool, cleanSender, nameKey, chatgpt.messages)
      else {
        const prior = await listWhatsAppNamedThreadMessages(pool, cleanSender, nameKey, 80)
        await replaceNamedThreadMessages(pool, cleanSender, nameKey, [...chatgpt.messages, ...prior])
      }
      return {
        thread: { sender: cleanSender, name_key: nameKey, name: display, prompt, source: 'chatgpt' },
        created: false,
        imported: chatgpt.messages.length,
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

function formatHistory(messages, limit = 12) {
  const recent = messages.slice(-limit)
  if (!recent.length) return 'No messages are stored in this thread yet.'
  return recent
    .map((row) => `${row.role === 'assistant' ? 'PBMP' : 'You'}: ${row.text}`)
    .join('\n')
}

async function threadSummary(pool, sender, thread, { loaded = false } = {}) {
  const messages = await listWhatsAppNamedThreadMessages(pool, sender, thread.name_key, 40)
  const lines = [
    `${loaded ? 'Thread loaded' : 'Thread'}: ${thread.name}`,
    `Messages: ${messages.length}`,
  ]
  if (thread.prompt) lines.push(`Prompt: ${thread.prompt}`)
  lines.push('', formatHistory(messages))
  return clip(lines.join('\n'))
}

export async function runWhatsAppThreadCommand(pool, sender, text) {
  const command = readWhatsAppThreadCommand(text)
  if (!command) return null
  if (!command.name) {
    const threads = await listNamedThreads(pool, sender)
    const names = threads.map((row) => row.name)
    const chatgpt = await listImportedChatGptThreads(pool, 12)
    const chatgptNames = chatgpt.map((row) => row.title)
    return [
      command.action === 'load' ? 'Send Load thread and the thread name.' : `Send ${command.action === 'show' ? 'Show' : 'Release'} thread and the thread name.`,
      names.length ? `Saved threads: ${names.join(', ')}` : 'No named threads are saved for this WhatsApp chat yet.',
      chatgptNames.length ? `ChatGPT threads: ${chatgptNames.join(', ')}` : 'No ChatGPT account threads are imported yet.',
      whatsAppThreadUsage(),
    ].join('\n')
  }

  if (command.action === 'show') {
    const chatgpt = await findImportedChatGptThread(pool, command.name)
    if (chatgpt?.ambiguous) {
      return `Several ChatGPT threads match "${command.name}": ${chatgpt.ambiguous.join(', ')}. Send the full thread name.`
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
        return clip([
          `ChatGPT thread: ${chatgpt.title}`,
          `Messages: ${chatgpt.messages.length}`,
          'Send Load thread ' + chatgpt.title + ' to continue this chat on WhatsApp.',
          '',
          formatHistory(chatgpt.messages),
        ].join('\n'))
      }
      const workbench = await findWorkbenchChat(pool, command.name)
      if (!workbench) {
        const imported = await countImportedChatGptThreads(pool)
        if (!imported) {
          return `No thread named "${command.name}" is saved yet. Import ChatGPT conversations.json in PBMP Workbench, then send Load thread ${command.name}.`
        }
        return `No thread named "${command.name}" is saved for this WhatsApp chat.`
      }
      return clip([
        `Saved PBMP chat: ${workbench.title}`,
        `Messages: ${workbench.messages.length}`,
        'Send Load thread ' + workbench.title + ' to continue this chat on WhatsApp.',
        '',
        formatHistory(workbench.messages),
      ].join('\n'))
    }
    const active = await activeWhatsAppNamedThread(pool, sender)
    return threadSummary(pool, sender, rows[0], { loaded: active?.name_key === rows[0].name_key })
  }

  if (command.action === 'release') {
    const active = await activeWhatsAppNamedThread(pool, sender)
    if (!active) return 'No thread is loaded on this WhatsApp chat.'
    if (active.name_key !== command.nameKey) {
      return `The loaded thread is "${active.name}". Send Release thread ${active.name} to stop it.`
    }
    await pool.query('DELETE FROM whatsapp_active_threads WHERE sender = ?', [senderKey(sender)])
    return `Thread released: ${active.name}\nWhatsApp is back on the normal chat.`
  }

  const ensured = await ensureNamedThread(pool, sender, command.name)
  if (ensured.ambiguous) {
    return `Several ChatGPT threads match "${command.name}": ${ensured.ambiguous.join(', ')}. Send the full thread name.`
  }
  await pool.query(
    `INSERT INTO whatsapp_active_threads (sender, name_key)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE name_key = VALUES(name_key), loaded_at = CURRENT_TIMESTAMP`,
    [senderKey(sender), ensured.thread.name_key],
  )
  const summary = await threadSummary(pool, sender, ensured.thread, { loaded: true })
  const intro = ensured.created && !ensured.imported
    ? (ensured.chatgptImported
      ? 'This thread is new. The next message will continue from here.'
      : 'This thread is new. ChatGPT account history is not imported yet, so earlier chatgpt.com messages are not in this thread.')
    : 'The next message will continue this thread history and prompt.'
  return clip(`${summary}\n\n${intro}\nSend Release thread ${ensured.thread.name} to stop.`)
}

export function loadedThreadSystemPrompt(thread) {
  const lines = [
    'You are ChatGPT on the common OpenAI account, reached through a PBMP WhatsApp thread.',
    `The loaded thread is "${thread?.name || 'thread'}".`,
    'Continue this thread. Use the earlier messages and the thread prompt.',
    'Answer the latest user message. Keep the reply suitable for WhatsApp.',
    'Write the reply in the order it should be sent.',
    'When an image belongs in the reply, put that image on its own line as GENERATE_IMAGE: followed by a detailed image prompt.',
    'Do not invent stored PBMP business figures.',
  ]
  if (thread?.prompt) lines.push(`Thread prompt: ${thread.prompt}`)
  return lines.join(' ')
}
