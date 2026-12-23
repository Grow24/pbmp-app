import assert from 'node:assert/strict'
import test from 'node:test'
import { cosineSimilarity, rankKnowledge, textHash, wantsStoredKnowledge } from './knowledge-rag.js'

test('cosine similarity ranks the closer stored vector first', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1)
  const ranked = rankKnowledge(
    [0.9, 0.1],
    [
      { slug: 'manual', vector: [0, 1] },
      { slug: 'policy', vector: [1, 0] },
    ],
    2,
  )
  assert.equal(ranked[0].slug, 'policy')
  assert.equal(ranked.length, 1)
})

test('a policy question uses stored knowledge and a web question does not', () => {
  assert.equal(wantsStoredKnowledge('search the sales review policy'), true)
  assert.equal(wantsStoredKnowledge('Research the latest NVIDIA outlook on the web'), false)
})

test('the same knowledge text keeps the same hash', () => {
  assert.equal(textHash('Sales review policy'), textHash('Sales review policy'))
  assert.notEqual(textHash('Sales review policy'), textHash('Product manual'))
})
