import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chatgptTitleKey,
  readChatGptExport,
  visibleChatGptMessages,
} from './chatgpt-export.js'

const sample = {
  title: 'AI Provider APIs Overview',
  conversation_id: 'conv-ai-provider',
  current_node: 'c',
  mapping: {
    root: { id: 'root', parent: null, children: ['a'], message: null },
    a: {
      id: 'a',
      parent: 'root',
      children: ['b'],
      message: {
        author: { role: 'user' },
        content: { content_type: 'text', parts: ['Compare the provider APIs.'] },
      },
    },
    old: {
      id: 'old',
      parent: 'a',
      children: [],
      message: {
        author: { role: 'assistant' },
        content: { content_type: 'text', parts: ['This abandoned branch should stay out.'] },
      },
    },
    b: {
      id: 'b',
      parent: 'a',
      children: ['c'],
      message: {
        author: { role: 'assistant' },
        content: { content_type: 'text', parts: ['OpenAI, Anthropic, and Gemini differ on auth and billing.'] },
      },
    },
    hidden: {
      id: 'hidden',
      parent: 'b',
      children: ['c'],
      message: {
        author: { role: 'assistant' },
        weight: 0,
        metadata: { is_visually_hidden_from_conversation: true },
        content: { content_type: 'text', parts: ['hidden'] },
      },
    },
    c: {
      id: 'c',
      parent: 'b',
      children: [],
      message: {
        author: { role: 'user' },
        content: { content_type: 'text', parts: ['Which one should PBMP use?'] },
      },
    },
  },
}

test('ChatGPT export keeps the visible branch for a titled thread', () => {
  const visible = visibleChatGptMessages(sample)
  assert.deepEqual(visible.map((row) => row.role), ['user', 'assistant', 'user'])
  assert.equal(visible[1].text.includes('OpenAI, Anthropic, and Gemini'), true)
  assert.equal(visible.some((row) => row.text.includes('abandoned')), false)
  const [conversation] = readChatGptExport([sample])
  assert.equal(conversation.title, 'AI Provider APIs Overview')
  assert.equal(chatgptTitleKey('  AI Provider APIs Overview '), 'ai provider apis overview')
  assert.equal(conversation.messages.length, 3)
})

test('ChatGPT export keeps a long opening message in full', () => {
  const opening = `Here, we will understand the APIs. ${'detail '.repeat(2000)}`.trim()
  const visible = visibleChatGptMessages({
    current_node: 'a',
    mapping: {
      a: {
        id: 'a',
        parent: null,
        message: {
          author: { role: 'user' },
          content: { content_type: 'text', parts: [opening] },
        },
      },
    },
  })
  assert.equal(visible.length, 1)
  assert.equal(visible[0].text, opening)
  assert.equal(visible[0].text.length > 8000, true)
})
