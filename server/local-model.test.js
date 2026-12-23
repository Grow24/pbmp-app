import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectLocalModel, localModelConfig } from './local-model.js'

test('local model config defaults to the local OpenAI-compatible port', () => {
  const config = localModelConfig({})
  assert.equal(config.url, 'http://127.0.0.1:11434/v1')
  assert.equal(config.alias, 'pbmp-local')
})

test('a reachable local model lists served ids', async () => {
  const result = await inspectLocalModel(
    { PBMP_LOCAL_MODEL_URL: 'http://local-model.test/v1', PBMP_LOCAL_MODEL: 'qwen-local' },
    async () => ({
      ok: true,
      json: async () => ({ data: [{ id: 'qwen-local' }] }),
    }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.model, 'qwen-local')
  assert.deepEqual(result.models, ['qwen-local'])
})
