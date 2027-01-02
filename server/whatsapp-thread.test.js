import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatThreadHistory,
  loadedThreadSystemPrompt,
  readWhatsAppThreadCommand,
  threadHistoryWindow,
  threadNameKey,
  THREAD_CONTEXT_LIMITS,
  whatsAppAgentThreadId,
  whatsAppThreadUsage,
} from './whatsapp-thread.js'

test('thread commands accept the numbered WhatsApp phrases', () => {
  assert.deepEqual(readWhatsAppThreadCommand('29. Load thread sales plan'), {
    action: 'load',
    name: 'sales plan',
    nameKey: 'sales plan',
  })
  assert.equal(readWhatsAppThreadCommand('Release thread sales plan').action, 'release')
  assert.equal(readWhatsAppThreadCommand('show thread Sales Plan').nameKey, 'sales plan')
  assert.equal(readWhatsAppThreadCommand('Load thread').name, '')
  assert.equal(readWhatsAppThreadCommand('Analyze opportunity United Oil'), null)
  assert.equal(threadNameKey('  Sales   Plan '), 'sales plan')
})

test('a loaded thread gets its own agent thread id and prompt', () => {
  assert.equal(whatsAppAgentThreadId('9198', null), 'whatsapp:9198')
  assert.equal(
    whatsAppAgentThreadId('9198', { name_key: 'sales plan' }),
    'whatsapp:9198:thread:sales plan',
  )
  assert.match(loadedThreadSystemPrompt({ name: 'sales plan', prompt: 'Keep the pricing decision.' }), /Keep the pricing decision/)
  assert.match(loadedThreadSystemPrompt({ name: 'sales plan' }), /Always reply in English/)
  assert.match(loadedThreadSystemPrompt({ name: 'sales plan' }), /follow the later update/)
  assert.match(whatsAppThreadUsage(), /Load thread sales plan/)
})

test('thread history starts from the first prompt', () => {
  const history = formatThreadHistory([
    { role: 'user', text: 'Here, we will understand the APIs from the main AI model providers.' },
    { role: 'assistant', text: 'I will build a provider-neutral map first.' },
    { role: 'assistant', text: 'I will make this an AI Model map.' },
  ])
  assert.match(history, /^1\. You: Here, we will understand the APIs/)
  assert.match(history, /3\. PBMP: I will make this an AI Model map/)
  assert.equal(history.includes('2. PBMP: I will build a provider-neutral map first.'), true)
})

test('a long thread keeps the opening prompt and the latest messages', () => {
  const messages = Array.from({ length: 33 }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    text: index === 0
      ? 'Here, we will understand the APIs from the main AI model providers.'
      : `Message ${index + 1} ${'detail '.repeat(80)}`,
  }))
  const windowed = threadHistoryWindow(messages, { maxMessages: 12, maxChars: 4000 })
  assert.equal(windowed[0].text.startsWith('Here, we will understand the APIs'), true)
  assert.equal(windowed.at(-1).text.startsWith('Message 33'), true)
  assert.equal(windowed.some((row) => /opening prompt and the latest messages/.test(row.text)), true)
})

test('a loaded WhatsApp thread keeps the middle messages that Workbench also keeps', () => {
  const messages = Array.from({ length: 64 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    text: index === 28
      ? 'Coolify management is Coolify Cloud at coolify.io.'
      : `Thread message ${index + 1} ${'detail '.repeat(400)}`,
  }))
  const kept = threadHistoryWindow(messages)
  assert.equal(THREAD_CONTEXT_LIMITS.maxMessages, 200)
  assert.equal(THREAD_CONTEXT_LIMITS.maxChars, 180000)
  assert.equal(kept.length, 64)
  assert.equal(kept.some((row) => row.text.includes('Coolify Cloud')), true)
  assert.equal(kept.some((row) => /Middle of the thread is omitted/.test(row.text)), false)
})
