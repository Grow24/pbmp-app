import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectLiteLLM, litellmHealthUrl, readChatConfig, readMediaConfig, resolveChatConfig } from './ai-config.js'

test('chat stays on the direct provider when LiteLLM is not fully set', () => {
  const config = readChatConfig({
    AI_BASE_URL: 'https://api.openai.com/v1',
    AI_API_KEY: 'direct-key',
    LITELLM_BASE_URL: 'http://127.0.0.1:4000/v1',
  })
  assert.equal(config.gateway, 'direct')
  assert.equal(config.base, 'https://api.openai.com/v1')
  assert.equal(config.key, 'direct-key')
  assert.equal(config.model, 'gpt-4o-mini')
})

test('chat uses LiteLLM when both gateway values are set', () => {
  const config = readChatConfig({
    AI_API_KEY: 'direct-key',
    LITELLM_BASE_URL: 'http://127.0.0.1:4000/v1/',
    LITELLM_MASTER_KEY: 'gateway-key',
  })
  assert.equal(config.gateway, 'litellm')
  assert.equal(config.base, 'http://127.0.0.1:4000/v1')
  assert.equal(config.key, 'gateway-key')
  assert.equal(config.model, 'pbmp-communication')
})

test('LiteLLM health stays on the gateway root', () => {
  assert.equal(litellmHealthUrl('http://pbmp-llm-gateway:4000/v1'), 'http://pbmp-llm-gateway:4000/health/liveliness')
})

test('LiteLLM inspection reports a refused gateway', async () => {
  const result = await inspectLiteLLM(
    {
      LITELLM_BASE_URL: 'http://pbmp-llm-gateway:4000/v1',
      LITELLM_MASTER_KEY: 'gateway-key',
    },
    async () => {
      const error = new Error('fetch failed')
      error.cause = { code: 'ECONNREFUSED' }
      throw error
    },
  )
  assert.equal(result.ok, false)
  assert.equal(result.error, 'ECONNREFUSED')
})

test('chat falls back to the direct provider when LiteLLM is down', async () => {
  const config = await resolveChatConfig(
    {
      AI_BASE_URL: 'https://api.openai.com/v1',
      AI_API_KEY: 'direct-key',
      AI_MODEL: 'gpt-4o-mini',
      LITELLM_BASE_URL: 'http://127.0.0.1:4001/v1',
      LITELLM_MASTER_KEY: 'gateway-key',
    },
    {},
    async () => {
      const error = new Error('fetch failed')
      error.cause = { code: 'ECONNREFUSED' }
      throw error
    },
  )
  assert.equal(config.gateway, 'direct')
  assert.equal(config.base, 'https://api.openai.com/v1')
  assert.equal(config.key, 'direct-key')
  assert.equal(config.model, 'gpt-4o-mini')
})

test('speech and images keep the direct provider key', () => {
  const media = readMediaConfig({
    AI_BASE_URL: 'https://api.openai.com/v1',
    AI_API_KEY: 'direct-key',
    LITELLM_BASE_URL: 'http://127.0.0.1:4000/v1',
    LITELLM_MASTER_KEY: 'gateway-key',
  })
  assert.equal(media.gateway, 'direct')
  assert.equal(media.key, 'direct-key')
  assert.equal(media.ttsModel, 'tts-1')
})
