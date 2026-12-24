import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectLocalModel, localModelConfig } from './local-model.js'

test('local model config defaults to llama.cpp and Ollama ports', () => {
  const config = localModelConfig({})
  assert.equal(config.url, 'http://127.0.0.1:11436/v1')
  assert.equal(config.alias, 'pbmp-local')
  assert.equal(config.llama.runtime, 'llama.cpp')
  assert.equal(config.ollama.url, 'http://127.0.0.1:11435/v1')
  assert.equal(config.ollama.alias, 'pbmp-ollama')
})

test('a reachable llama.cpp server lists served ids and Ollama is reported separately', async () => {
  const result = await inspectLocalModel(
    {
      PBMP_LLAMA_URL: 'http://llama.test/v1',
      PBMP_OLLAMA_URL: 'http://ollama.test/v1',
      PBMP_LOCAL_MODEL: 'qwen-local',
    },
    async (href) => ({
      ok: true,
      json: async () => ({
        data: [{ id: String(href).includes('ollama') ? 'qwen2.5:0.5b' : 'qwen-local' }],
      }),
    }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.runtime, 'llama.cpp')
  assert.equal(result.model, 'qwen-local')
  assert.equal(result.ollama.ok, true)
  assert.deepEqual(result.ollama.models, ['qwen2.5:0.5b'])
})
