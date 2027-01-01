/** Import a downloaded ChatGPT export zip: conversation shards plus referenced images. */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatgptAssetId, sniffImageMime } from './chatgpt-visual.js'
import {
  importChatGptAsset,
  importChatGptConversations,
  readChatGptExport,
} from './chatgpt-export.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZIP_SCRIPT = path.join(ROOT, 'scripts', 'chatgpt_zip.py')
const MAX_ZIP_BYTES = 8 * 1024 * 1024 * 1024
const MAX_ASSET_BYTES = 20 * 1024 * 1024
const IMAGE_BATCH = 20

const uploads = new Map()
let currentJob = idleStatus()
let inboxBusy = false

function idleStatus() {
  return {
    state: 'idle',
    phase: '',
    fileName: '',
    uploaded: 0,
    size: 0,
    imported: 0,
    messages: 0,
    assets: 0,
    missingAssets: 0,
    skippedAssets: 0,
    imageTotal: 0,
    error: '',
    finishedAt: '',
  }
}

export function chatgptDataDir(env = process.env) {
  const configured = String(env.CHATGPT_DATA_DIR || '').trim()
  if (configured) return configured
  return path.join(ROOT, 'data', 'chatgpt')
}

export function chatgptInboxDir(env = process.env) {
  return path.join(chatgptDataDir(env), 'inbox')
}

export function chatgptWorkDir(env = process.env) {
  return path.join(chatgptDataDir(env), 'work')
}

export function chatgptUploadDir(env = process.env) {
  return path.join(chatgptDataDir(env), 'uploads')
}

export function chatgptImportStatus() {
  return { ...currentJob }
}

function setStatus(patch) {
  currentJob = { ...currentJob, ...patch }
  return chatgptImportStatus()
}

function runPython(args, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [ZIP_SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'] })
    const stdout = []
    const stderr = []
    child.stdout.on('data', (chunk) => stdout.push(chunk))
    child.stderr.on('data', (chunk) => stderr.push(chunk))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(Buffer.concat(stderr).toString('utf8').slice(0, 400) || `chatgpt_zip_exit_${code}`))
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(stdout).toString('utf8') || '{}'))
      } catch (error) {
        reject(error)
      }
    })
    child.stdin.end(input)
  })
}

export async function listChatGptZipMembers(zipPath) {
  const result = await runPython(['list', zipPath])
  return Array.isArray(result.members) ? result.members : []
}

async function extractChatGptZipMembers(zipPath, destDir, names) {
  if (!names.length) return []
  const result = await runPython(['extract', zipPath, destDir], JSON.stringify(names))
  return Array.isArray(result.extracted) ? result.extracted : []
}

function conversationJsonMembers(members) {
  return members
    .filter((row) => row.kind === 'json' && /^conversations(-\d+)?\.json$/.test(row.base))
    .sort((a, b) => a.base.localeCompare(b.base, undefined, { numeric: true }))
}

function collectAssetIds(conversations) {
  const ids = new Set()
  for (const conversation of conversations) {
    for (const message of conversation.messages || []) {
      for (const part of message.parts || []) {
        if (part?.type === 'image' && part.assetId) ids.add(part.assetId)
      }
    }
  }
  return ids
}

function readAssetFileNames(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {}
  try {
    const payload = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}
  } catch {
    return {}
  }
}

function datMemberForAsset(members, assetId) {
  const id = chatgptAssetId(assetId)
  if (!id) return null
  const wanted = `${id}.dat`.toLowerCase()
  return members.find((row) => row.kind === 'dat' && row.base.toLowerCase() === wanted) || null
}

export async function importChatGptZip(pool, zipPath, { onProgress } = {}) {
  const stat = await fsp.stat(zipPath)
  if (!stat.isFile()) throw new Error('ChatGPT export zip is missing.')
  if (stat.size > MAX_ZIP_BYTES) throw new Error('ChatGPT export zip is larger than 8 GB.')

  const members = await listChatGptZipMembers(zipPath)
  const jsonMembers = conversationJsonMembers(members)
  if (!jsonMembers.length) {
    throw new Error('ChatGPT export zip must contain conversations.json or conversations-000.json shards.')
  }

  const workDir = path.join(chatgptWorkDir(), `import-${Date.now()}`)
  await fsp.mkdir(workDir, { recursive: true })
  const report = (patch) => {
    if (typeof onProgress === 'function') onProgress(patch)
  }

  try {
    report({ phase: 'conversations', imported: 0, messages: 0, assets: 0 })
    const assetMapMember = members.find((row) => row.base === 'conversation_asset_file_names.json')
    const extractNames = jsonMembers.map((row) => row.name)
    if (assetMapMember) extractNames.push(assetMapMember.name)
    await extractChatGptZipMembers(zipPath, workDir, extractNames)

    let imported = 0
    let messages = 0
    const titles = []
    const assetIds = new Set()
    for (const member of jsonMembers) {
      const payload = JSON.parse(await fsp.readFile(path.join(workDir, member.base), 'utf8'))
      const result = await importChatGptConversations(pool, payload)
      imported += result.imported
      messages += result.messages
      titles.push(...result.titles)
      for (const id of collectAssetIds(readChatGptExport(payload))) assetIds.add(id)
      report({ phase: 'conversations', imported, messages, assets: 0 })
    }

    const fileNames = readAssetFileNames(path.join(workDir, 'conversation_asset_file_names.json'))
    let assets = 0
    let missingAssets = 0
    let skippedAssets = 0
    const ids = [...assetIds]
    report({ phase: 'images', imported, messages, assets, missingAssets, skippedAssets, imageTotal: ids.length })

    for (let offset = 0; offset < ids.length; offset += IMAGE_BATCH) {
      const batch = ids.slice(offset, offset + IMAGE_BATCH)
      const extractNamesForBatch = []
      const memberByAsset = new Map()
      for (const assetId of batch) {
        const member = datMemberForAsset(members, assetId)
        if (!member) {
          missingAssets += 1
          continue
        }
        if (member.size > MAX_ASSET_BYTES) {
          skippedAssets += 1
          continue
        }
        memberByAsset.set(assetId, member)
        extractNamesForBatch.push(member.name)
      }
      const extracted = await extractChatGptZipMembers(zipPath, workDir, extractNamesForBatch)
      const extractedByBase = new Map(extracted.map((row) => [row.base, row.path]))
      for (const assetId of batch) {
        const member = memberByAsset.get(assetId)
        if (!member) continue
        const filePath = extractedByBase.get(member.base)
        if (!filePath || !fs.existsSync(filePath)) {
          missingAssets += 1
          continue
        }
        const bytes = await fsp.readFile(filePath)
        await fsp.unlink(filePath).catch(() => {})
        const mime = sniffImageMime(bytes)
        if (!mime.startsWith('image/')) {
          skippedAssets += 1
          continue
        }
        const filename = String(fileNames[member.base] || fileNames[`${assetId}.dat`] || member.base).slice(0, 240)
        await importChatGptAsset(pool, { assetId, mime, filename, bytes })
        assets += 1
      }
      report({ phase: 'images', imported, messages, assets, missingAssets, skippedAssets, imageTotal: ids.length })
    }

    return {
      imported,
      messages,
      titles,
      assets,
      missingAssets,
      skippedAssets,
      imageTotal: ids.length,
      shards: jsonMembers.map((row) => row.base),
    }
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
  }
}

export async function ensureChatGptDirs(env = process.env) {
  await fsp.mkdir(chatgptInboxDir(env), { recursive: true })
  await fsp.mkdir(chatgptWorkDir(env), { recursive: true })
  await fsp.mkdir(chatgptUploadDir(env), { recursive: true })
}

function safeUploadName(name) {
  const base = path.basename(String(name || 'chatgpt-export.zip')).replace(/[^\w.-]+/g, '_')
  return base.toLowerCase().endsWith('.zip') ? base : `${base || 'chatgpt-export'}.zip`
}

export async function startChatGptZipUpload({ name, size }) {
  if (currentJob.state === 'uploading' || currentJob.state === 'importing') {
    throw new Error('A ChatGPT export import is already running.')
  }
  const bytes = Number(size) || 0
  if (bytes <= 0) throw new Error('ChatGPT export zip size is required.')
  if (bytes > MAX_ZIP_BYTES) throw new Error('ChatGPT export zip is larger than 8 GB.')
  await ensureChatGptDirs()
  const uploadId = `zip-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
  const filePath = path.join(chatgptUploadDir(), `${uploadId}.zip`)
  await fsp.writeFile(filePath, Buffer.alloc(0))
  uploads.set(uploadId, { filePath, size: bytes, uploaded: 0, name: safeUploadName(name) })
  setStatus({
    ...idleStatus(),
    state: 'uploading',
    phase: 'upload',
    fileName: safeUploadName(name),
    size: bytes,
  })
  return { uploadId, chunkSize: 8 * 1024 * 1024 }
}

export async function appendChatGptZipChunk(uploadId, offset, chunk) {
  const upload = uploads.get(uploadId)
  if (!upload) throw new Error('ChatGPT zip upload was not found.')
  const start = Number(offset) || 0
  if (start !== upload.uploaded) throw new Error('ChatGPT zip upload offset did not match.')
  const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk || [])
  if (!bytes.length) throw new Error('ChatGPT zip chunk is empty.')
  if (upload.uploaded + bytes.length > upload.size) throw new Error('ChatGPT zip chunk is larger than the declared size.')
  await fsp.appendFile(upload.filePath, bytes)
  upload.uploaded += bytes.length
  setStatus({ uploaded: upload.uploaded, size: upload.size, state: 'uploading', phase: 'upload' })
  return { uploaded: upload.uploaded, size: upload.size }
}

export async function finishChatGptZipUpload(pool, uploadId) {
  const upload = uploads.get(uploadId)
  if (!upload) throw new Error('ChatGPT zip upload was not found.')
  if (upload.uploaded !== upload.size) throw new Error('ChatGPT zip upload is incomplete.')
  uploads.delete(uploadId)
  setStatus({
    ...idleStatus(),
    state: 'importing',
    phase: 'conversations',
    fileName: upload.name,
    size: upload.size,
    uploaded: upload.uploaded,
  })
  void runChatGptZipImport(pool, upload.filePath, upload.name).catch((error) => {
    console.error('ChatGPT export zip could not be imported', error?.message || error)
  })
  return { started: true, status: chatgptImportStatus() }
}

export async function runChatGptZipImport(pool, zipPath, fileName = '') {
  setStatus({
    ...idleStatus(),
    state: 'importing',
    phase: 'conversations',
    fileName: fileName || path.basename(zipPath),
    size: fs.existsSync(zipPath) ? fs.statSync(zipPath).size : 0,
    uploaded: fs.existsSync(zipPath) ? fs.statSync(zipPath).size : 0,
  })
  try {
    const result = await importChatGptZip(pool, zipPath, {
      onProgress: (patch) => setStatus({ state: 'importing', ...patch }),
    })
    setStatus({
      state: 'done',
      phase: 'done',
      imported: result.imported,
      messages: result.messages,
      assets: result.assets,
      missingAssets: result.missingAssets,
      skippedAssets: result.skippedAssets,
      imageTotal: result.imageTotal,
      error: '',
      finishedAt: new Date().toISOString(),
    })
    await fsp.unlink(zipPath).catch(() => {})
    return { ...result, status: chatgptImportStatus() }
  } catch (error) {
    setStatus({
      state: 'error',
      phase: 'error',
      error: error?.message || 'ChatGPT export zip could not be imported',
      finishedAt: new Date().toISOString(),
    })
    throw error
  }
}

async function fileSizeStable(filePath) {
  const first = await fsp.stat(filePath)
  await new Promise((resolve) => setTimeout(resolve, 1200))
  const second = await fsp.stat(filePath)
  return first.size > 0 && first.size === second.size
}

export async function importChatGptInbox(pool, env = process.env) {
  if (inboxBusy || currentJob.state === 'uploading' || currentJob.state === 'importing') {
    return { skipped: true }
  }
  await ensureChatGptDirs(env)
  const inbox = chatgptInboxDir(env)
  const names = (await fsp.readdir(inbox)).filter((name) => name.toLowerCase().endsWith('.zip')).sort()
  if (!names.length) return { skipped: true }
  const zipPath = path.join(inbox, names[0])
  if (!await fileSizeStable(zipPath)) return { skipped: true, waiting: true }
  inboxBusy = true
  try {
    const result = await runChatGptZipImport(pool, zipPath, names[0])
    return { skipped: false, ...result }
  } finally {
    inboxBusy = false
  }
}

export function startChatGptInboxWatcher(pool, env = process.env) {
  const tick = () => {
    importChatGptInbox(pool, env).catch((error) => {
      console.error('ChatGPT inbox zip could not be imported', error?.message || error)
    })
  }
  tick()
  return setInterval(tick, 8000)
}
