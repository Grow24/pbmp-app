import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildThreadContext,
  chatGptThreadSystemPrompt,
  getChatGptThread,
  isUnreachableModelReply,
  openChatGptThread,
  renderChatGptThread,
  saveChatGptThreadTurn,
  searchChatGptThreads,
} from './chatgpt-thread-tools.js'

function memoryPool() {
  const conversations = [
    { conversation_id: 'conv-ai-provider', title: 'AI Provider APIs Overview', title_key: 'ai provider apis overview', updated_at_unix: 2 },
    { conversation_id: 'conv-other', title: 'Desktop Tech Stack', title_key: 'desktop tech stack', updated_at_unix: 1 },
  ]
  const messages = [
    { id: 1, conversation_id: 'conv-ai-provider', role: 'user', text: 'Compare the provider APIs.', parts_json: '[{"type":"text","text":"Compare the provider APIs."}]' },
    { id: 2, conversation_id: 'conv-ai-provider', role: 'assistant', text: 'OpenAI, Anthropic, and Gemini differ.', parts_json: '[{"type":"image","assetId":"file_abc123"},{"type":"text","text":"OpenAI, Anthropic, and Gemini differ."}]' },
  ]
  const workbench = []
  const links = []
  const projects = [{ id: 7 }]
  return {
    conversations,
    messages,
    workbench,
    links,
    async query(sql, params = []) {
      const text = String(sql)
      if (text.includes('FROM chatgpt_imported_conversations') && text.includes('title_key LIKE')) {
        const needle = String(params[0] || '').replace(/%/g, '')
        return [conversations.filter((row) => row.title_key.includes(needle))]
      }
      if (text.includes('FROM chatgpt_imported_conversations') && text.includes('conversation_id =')) {
        return [conversations.filter((row) => row.conversation_id === params[0])]
      }
      if (text.includes('FROM chatgpt_imported_conversations') && text.includes('title_key =')) {
        return [conversations.filter((row) => row.title_key === params[0])]
      }
      if (text.includes('FROM chatgpt_imported_conversations')) {
        return [conversations]
      }
      if (text.includes('FROM chatgpt_imported_messages')) {
        return [messages.filter((row) => row.conversation_id === params[0])]
      }
      if (text.includes('INSERT INTO ai_conversations')) {
        workbench.push({ id: params[0], project_id: params[1], title: params[6] })
        return [{}]
      }
      if (text.includes('FROM ai_conversations WHERE id')) {
        return [workbench.filter((row) => row.id === params[0])]
      }
      if (text.includes('INSERT INTO ai_messages')) {
        return [{}]
      }
      if (text.includes('INSERT INTO chatgpt_workbench_threads')) {
        links.push({ chatgpt_conversation_id: params[0], workbench_conversation_id: params[1], title: params[2] })
        return [{}]
      }
      if (text.includes('FROM chatgpt_workbench_threads') && text.includes('chatgpt_conversation_id')) {
        return [links.filter((row) => row.chatgpt_conversation_id === params[0])]
      }
      if (text.includes('INSERT INTO chatgpt_imported_messages')) {
        messages.push({
          id: messages.length + 1,
          conversation_id: params[0],
          role: params[1],
          text: params[2],
          parts_json: params[3],
        })
        return [{}]
      }
      if (text.includes('SELECT id FROM ai_projects')) return [projects]
      throw new Error(`unexpected sql: ${text}`)
    },
  }
}

test('search and get extract one imported ChatGPT thread', async () => {
  const pool = memoryPool()
  const found = await searchChatGptThreads(pool, 'provider')
  assert.equal(found.length, 1)
  assert.equal(found[0].title, 'AI Provider APIs Overview')
  const thread = await getChatGptThread(pool, found[0].id)
  const rendered = renderChatGptThread(thread.messages)
  assert.equal(rendered[0].text, 'Compare the provider APIs.')
  assert.equal(rendered[1].images[0].url, '/api/chatgpt/assets/file_abc123')
  const context = buildThreadContext(rendered)
  assert.equal(context[0].role, 'user')
  assert.equal(context[1].text.includes('[Image attached]'), true)
  const cleaned = buildThreadContext([
    ...rendered,
    { role: 'assistant', text: 'I could not reach the configured model (fetch failed). Continuing with the saved thread history.' },
  ])
  assert.equal(cleaned.some((item) => isUnreachableModelReply(item.text)), false)
  const longThread = Array.from({ length: 58 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    text: index === 13
      ? 'Existing server transfer: Not permitted. I have purchased a server from Hetzner and successfully connected it to Coolify.'
      : `Thread message ${index + 1} ${'detail '.repeat(400)}`,
  }))
  const kept = buildThreadContext(longThread)
  assert.equal(kept.length, 58)
  assert.equal(kept.some((item) => item.text.includes('connected it to Coolify')), true)
  assert.equal(kept.some((item) => /Middle of the thread is omitted/.test(item.text)), false)
})

test('a continued ChatGPT thread is instructed to reply in English', () => {
  assert.match(chatGptThreadSystemPrompt({ title: 'AI Provider APIs Overview' }), /Always reply in English/)
})

test('open binds the thread and save stores the next turn', async () => {
  const pool = memoryPool()
  const opened = await openChatGptThread(pool, { threadId: 'conv-ai-provider', projectId: 7 })
  assert.equal(opened.created, true)
  assert.equal(opened.title, 'AI Provider APIs Overview')
  const again = await openChatGptThread(pool, { threadId: 'conv-ai-provider', projectId: 7 })
  assert.equal(again.created, false)
  assert.equal(again.conversationId, opened.conversationId)
  const saved = await saveChatGptThreadTurn(pool, {
    threadId: 'conv-ai-provider',
    role: 'user',
    text: 'Which provider should PBMP keep?',
  })
  assert.equal(saved.saved, true)
  const thread = await getChatGptThread(pool, 'conv-ai-provider')
  assert.equal(thread.messages.at(-1).text, 'Which provider should PBMP keep?')
})
