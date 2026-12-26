import assert from 'node:assert/strict'
import test from 'node:test'
import { detectSituation, inspectRouter, preferredProvider, routeModel } from './model-router.js'

test('everyday chat uses the communication alias', () => {
  assert.equal(detectSituation('What does this canvas show?'), 'communication')
  const routed = routeModel({
    message: 'What does this canvas show?',
    gateway: 'litellm',
    env: { OPENAI_API_KEY: 'openai-key' },
  })
  assert.equal(routed.alias, 'pbmp-communication')
  assert.equal(routed.provider, 'openai')
})

test('lead qualification uses the reasoning alias', () => {
  const routed = routeModel({
    message: 'Qualify the stored leads and draft follow-ups.',
    gateway: 'litellm',
    env: { OPENAI_API_KEY: 'openai-key' },
  })
  assert.equal(routed.situation, 'reasoning')
  assert.equal(routed.alias, 'pbmp-reasoning')
})

test('OpenRouter aliases are used only when that provider is selected and the key is set', () => {
  const env = {
    OPENAI_API_KEY: 'openai-key',
    OPENROUTER_API_KEY: 'or-key',
    PBMP_LLM_PROVIDER: 'openrouter',
  }
  assert.equal(preferredProvider(env), 'openrouter')
  const routed = routeModel({
    message: 'Triage the incoming tickets.',
    gateway: 'litellm',
    env,
  })
  assert.equal(routed.alias, 'pbmp-or-reasoning')
  assert.equal(routed.provider, 'openrouter')
})

test('a missing OpenRouter key keeps the OpenAI aliases', () => {
  const env = { OPENAI_API_KEY: 'openai-key', PBMP_LLM_PROVIDER: 'openrouter' }
  assert.equal(preferredProvider(env), 'openai')
  const snapshot = inspectRouter(env, 'litellm')
  assert.equal(snapshot.openrouter, false)
  assert.equal(snapshot.rules.find((rule) => rule.situation === 'communication').alias, 'pbmp-communication')
})

test('local and Ollama questions stay on their own aliases', () => {
  const llama = routeModel({
    message: 'Use the local model and say hello.',
    gateway: 'litellm',
    env: { OPENAI_API_KEY: 'openai-key', OPENROUTER_API_KEY: 'or-key', PBMP_LLM_PROVIDER: 'openrouter' },
  })
  assert.equal(llama.situation, 'local')
  assert.equal(llama.alias, 'pbmp-local')

  const ollama = routeModel({
    message: 'Use ollama and say hello.',
    gateway: 'litellm',
    env: { OPENAI_API_KEY: 'openai-key' },
  })
  assert.equal(ollama.situation, 'ollama')
  assert.equal(ollama.alias, 'pbmp-ollama')
})

test('vLLM questions stay on the virtual LLM alias', () => {
  const routed = routeModel({
    message: 'Use vllm and say hello.',
    gateway: 'litellm',
    env: { OPENAI_API_KEY: 'openai-key', OPENROUTER_API_KEY: 'or-key', PBMP_LLM_PROVIDER: 'openrouter' },
  })
  assert.equal(routed.situation, 'vllm')
  assert.equal(routed.alias, 'pbmp-vllm')
  assert.equal(detectSituation('Use the virtual LLM and say hello.'), 'vllm')
  assert.equal(inspectRouter({ OPENAI_API_KEY: 'openai-key' }, 'litellm').rules.some((rule) => rule.alias === 'pbmp-vllm'), true)
})

test('direct chat keeps the configured model', () => {
  const routed = routeModel({
    message: 'Qualify the stored leads.',
    gateway: 'direct',
    fallbackModel: 'gpt-4o-mini',
  })
  assert.equal(routed.alias, 'gpt-4o-mini')
  assert.equal(routed.provider, 'direct')
})
