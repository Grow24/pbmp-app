/** Embedding search over stored PBMP policies and manuals. Falls back when embeddings are unavailable. */

import { createHash } from 'node:crypto'
import { pool } from './db.js'
import { readMediaConfig } from './ai-config.js'

const EMBEDDING_MODEL = 'text-embedding-3-small'

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

export function wantsStoredKnowledge(message) {
  const text = String(message || '').trim().toLowerCase()
  if (!text) return false
  if (['on the web', 'from the web', 'web search', 'search the web', 'latest news', 'gpt researcher'].some((hint) => text.includes(hint))) {
    return false
  }
  return /\b(policy|policies|manual|knowledge|handbook)\b/.test(text)
}

export function knowledgeText(row) {
  return [row.title, row.kind, row.body].filter(Boolean).join('\n')
}

export function textHash(text) {
  return createHash('sha256').update(String(text || '')).digest('hex')
}

export function cosineSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) return 0
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let i = 0; i < left.length; i += 1) {
    const a = Number(left[i]) || 0
    const b = Number(right[i]) || 0
    dot += a * b
    leftNorm += a * a
    rightNorm += b * b
  }
  if (!leftNorm || !rightNorm) return 0
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm))
}

export function rankKnowledge(queryVector, rows, limit = 5) {
  const ranked = rows
    .map((row) => ({ ...row, score: cosineSimilarity(queryVector, row.vector) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
  if (!ranked.length) return []
  const floor = Math.max(0.35, ranked[0].score - 0.12)
  return ranked.filter((row) => row.score >= floor).slice(0, limit)
}

export function embeddingConfig(env = process.env, stored = {}) {
  const media = readMediaConfig(env, stored)
  return {
    base: media.base,
    key: media.key,
    model: envFirst(env, ['PBMP_EMBEDDING_MODEL']) || EMBEDDING_MODEL,
    configured: Boolean(media.key),
  }
}

export async function embedTexts(texts, config = embeddingConfig(), fetchImpl = fetch) {
  if (!config.configured) throw new Error('Embeddings need a saved model key.')
  const input = (Array.isArray(texts) ? texts : [texts]).map((item) => String(item || ''))
  const response = await fetchImpl(`${config.base.replace(/\/$/, '')}/embeddings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({ model: config.model, input }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error?.message || `Embeddings returned ${response.status}`)
  const rows = Array.isArray(body.data) ? body.data : []
  return rows
    .slice()
    .sort((a, b) => Number(a.index || 0) - Number(b.index || 0))
    .map((item) => item.embedding)
}

async function ensureEmbeddingTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_knowledge_embeddings (
      slug VARCHAR(64) NOT NULL PRIMARY KEY,
      model VARCHAR(80) NOT NULL,
      text_hash CHAR(64) NOT NULL,
      vector_json LONGTEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
}

export async function indexKnowledge(embedImpl = embedTexts) {
  await ensureEmbeddingTable()
  const config = embeddingConfig()
  const [rows] = await pool.query('SELECT slug, title, kind, body FROM pbmp_knowledge ORDER BY id')
  const [stored] = await pool.query('SELECT slug, model, text_hash FROM pbmp_knowledge_embeddings')
  const known = new Map(stored.map((row) => [row.slug, row]))
  const missing = rows.filter((row) => {
    const current = known.get(row.slug)
    return !current || current.model !== config.model || current.text_hash !== textHash(knowledgeText(row))
  })
  if (!missing.length) return { indexed: 0, total: rows.length }
  const vectors = await embedImpl(missing.map((row) => knowledgeText(row)), config)
  for (let i = 0; i < missing.length; i += 1) {
    const vector = vectors[i]
    if (!Array.isArray(vector) || !vector.length) continue
    await pool.query(
      `INSERT INTO pbmp_knowledge_embeddings (slug, model, text_hash, vector_json)
       VALUES (?,?,?,?)
       ON DUPLICATE KEY UPDATE model=VALUES(model), text_hash=VALUES(text_hash), vector_json=VALUES(vector_json)`,
      [missing[i].slug, config.model, textHash(knowledgeText(missing[i])), JSON.stringify(vector)],
    )
  }
  return { indexed: missing.length, total: rows.length }
}

export async function searchKnowledgeRag(query, limit = 5, embedImpl = embedTexts) {
  const text = String(query || '').trim()
  if (!text) return null
  const config = embeddingConfig()
  if (!config.configured) return null
  await indexKnowledge(embedImpl)
  const [embedded] = await pool.query(
    `SELECT k.slug, k.title, k.kind, k.body, k.data_as_of, e.vector_json
     FROM pbmp_knowledge k
     JOIN pbmp_knowledge_embeddings e ON e.slug = k.slug`,
  )
  if (!embedded.length) return null
  const [queryVector] = await embedImpl([text], config)
  if (!Array.isArray(queryVector) || !queryVector.length) return null
  const ranked = rankKnowledge(
    queryVector,
    embedded.map((row) => ({
      slug: row.slug,
      title: row.title,
      kind: row.kind,
      body: row.body,
      data_as_of: row.data_as_of,
      vector: JSON.parse(row.vector_json),
    })),
    limit,
  )
  if (!ranked.length) return null
  return {
    query: text,
    source: 'rag',
    rows: ranked.map((row) => ({
      slug: row.slug,
      title: row.title,
      kind: row.kind,
      body: row.body,
      data_as_of: row.data_as_of,
      score: Math.round(row.score * 1000) / 1000,
    })),
  }
}
