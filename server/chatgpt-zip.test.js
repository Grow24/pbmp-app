import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { importChatGptZip, listChatGptZipMembers } from './chatgpt-zip.js'

function makeFixtureZip(dir) {
  const zipPath = path.join(dir, 'chatgpt-export.zip')
  const script = `
import json, zipfile, pathlib
root = pathlib.Path(${JSON.stringify(dir)})
conversation = {
  "title": "AI Provider APIs Overview",
  "conversation_id": "conv-ai-provider",
  "current_node": "a",
  "mapping": {
    "a": {
      "id": "a",
      "parent": None,
      "message": {
        "author": {"role": "user"},
        "content": {
          "content_type": "multimodal_text",
          "parts": [
            {"content_type": "image_asset_pointer", "asset_pointer": "sediment://file_abc123"},
            "Here, we will understand the APIs from the main AI model providers."
          ]
        }
      }
    }
  }
}
png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082")
with zipfile.ZipFile(root / "chatgpt-export.zip", "w") as archive:
    archive.writestr("conversations-000.json", json.dumps([conversation]))
    archive.writestr("conversation_asset_file_names.json", json.dumps({"file_abc123.dat": "opening.png"}))
    archive.writestr("file_abc123.dat", png)
    archive.writestr("../escape.dat", b"nope")
`
  const result = spawnSync('python3', ['-c', script], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(result.stderr || 'fixture zip could not be created')
  }
  return zipPath
}

function memoryPool() {
  const conversations = []
  const messages = []
  const assets = []
  return {
    conversations,
    messages,
    assets,
    async query(sql, params = []) {
      const text = String(sql)
      if (text.includes('INSERT INTO chatgpt_imported_conversations')) {
        conversations.push({ id: params[0], title: params[1] })
        return [{}]
      }
      if (text.includes('DELETE FROM chatgpt_imported_messages')) return [{}]
      if (text.includes('INSERT INTO chatgpt_imported_messages')) {
        messages.push({ conversationId: params[0], role: params[1], text: params[2], parts: params[3] })
        return [{}]
      }
      if (text.includes('INSERT INTO chatgpt_imported_assets')) {
        assets.push({ assetId: params[0], mime: params[1], filename: params[2], bytes: params[3] })
        return [{}]
      }
      throw new Error(`unexpected sql: ${text}`)
    },
  }
}

test('ChatGPT zip lists conversation shards and image files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgpt-zip-'))
  const zipPath = makeFixtureZip(dir)
  const members = await listChatGptZipMembers(zipPath)
  assert.equal(members.some((row) => row.base === 'conversations-000.json'), true)
  assert.equal(members.some((row) => row.base === 'file_abc123.dat'), true)
  assert.equal(members.some((row) => row.base === 'escape.dat'), false)
})

test('ChatGPT zip import stores the thread and referenced image', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgpt-zip-'))
  process.env.CHATGPT_DATA_DIR = dir
  const zipPath = makeFixtureZip(dir)
  const pool = memoryPool()
  const result = await importChatGptZip(pool, zipPath)
  assert.equal(result.imported, 1)
  assert.equal(result.messages, 1)
  assert.equal(result.assets, 1)
  assert.equal(result.missingAssets, 0)
  assert.equal(pool.conversations[0].title, 'AI Provider APIs Overview')
  assert.match(pool.messages[0].text, /main AI model providers/)
  assert.equal(pool.assets[0].assetId, 'file_abc123')
  assert.equal(pool.assets[0].mime, 'image/png')
  assert.equal(pool.assets[0].filename, 'opening.png')
})
