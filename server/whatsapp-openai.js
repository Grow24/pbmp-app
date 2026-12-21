/** WhatsApp pipe to the common ChatGPT account. The API key stays on the server. */

const DEFAULT_ACCOUNT = 'grow24.ai.collaboration@gmail.com'

export function commonOpenAiAccount(env = process.env) {
  return String(env.OPENAI_COMMON_ACCOUNT || DEFAULT_ACCOUNT).trim().toLowerCase()
}

function cleanPhrase(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

export function readOpenAiConnect(text, env = process.env) {
  const value = cleanPhrase(text)
  const match = value.match(/^connect to openai(?:\s*\(\s*([^)]+?)\s*\)|\s+(\S+@\S+))$/i)
  if (!match) return null
  const email = String(match[1] || match[2] || '').trim().toLowerCase()
  const account = commonOpenAiAccount(env)
  return {
    email,
    account,
    matched: Boolean(email) && email === account,
  }
}

export function wantsOpenAiDisconnect(text) {
  return /^disconnect from openai$/i.test(cleanPhrase(text))
}

export function wantsGeneratedImage(text) {
  const value = cleanPhrase(text).toLowerCase()
  if (!value) return false
  const asksMake = /\b(generate|create|draw|make|design|paint|banao|bana do|banado)\b/.test(value)
  const namesImage = /\b(image|picture|photo|pic|illustration|logo|poster|tasveer|chitra)\b/.test(value)
  return asksMake && namesImage
}

export function readGeneratedImagePrompt(reply) {
  const text = String(reply || '').trim()
  const match = text.match(/^GENERATE_IMAGE:\s*([\s\S]+)$/i)
  return match ? match[1].trim().slice(0, 1000) : ''
}

function imageFromPart(part) {
  const url = String(part?.image_url?.url || part?.image_url || part?.url || '').trim()
  const b64 = String(part?.b64_json || part?.image_base64 || '').trim()
  if (b64) return { type: 'image', bytes: Buffer.from(b64, 'base64'), mime: 'image/png', url: '' }
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) return null
    return { type: 'image', bytes: Buffer.from(match[2], 'base64'), mime: match[1], url: '' }
  }
  if (/^https?:\/\//i.test(url)) return { type: 'image', bytes: null, mime: '', url }
  return null
}

/** Split a ChatGPT reply into the text and image parts, in the order they were written. */
export function readChatGptPacket(reply) {
  const parts = []
  let buffer = []
  const flush = () => {
    const text = buffer.join('\n').trim()
    if (text) parts.push({ type: 'text', text })
    buffer = []
  }
  for (const line of String(reply || '').replace(/\r\n/g, '\n').split('\n')) {
    const match = line.trim().match(/^GENERATE_IMAGE:\s*(.+)$/i)
    if (match) {
      flush()
      parts.push({ type: 'image', prompt: match[1].trim().slice(0, 1000), bytes: null, mime: '', url: '' })
    } else {
      buffer.push(line)
    }
  }
  flush()
  return parts
}

export function readChatGptContent(content) {
  if (typeof content === 'string' || content == null) return readChatGptPacket(content)
  if (!Array.isArray(content)) return readChatGptPacket(String(content || ''))
  const parts = []
  for (const part of content) {
    if (typeof part === 'string') {
      parts.push(...readChatGptPacket(part))
      continue
    }
    const image = imageFromPart(part)
    if (image?.bytes?.length || image?.url) {
      parts.push(image)
      continue
    }
    const text = String(part?.text || '').trim()
    if (text) parts.push(...readChatGptPacket(text))
  }
  return parts
}

export function chatGptPacketText(parts) {
  return (Array.isArray(parts) ? parts : [])
    .map((part) => (part?.type === 'image' ? `GENERATE_IMAGE: ${part.prompt || 'generated image'}` : String(part?.text || '').trim()))
    .filter(Boolean)
    .join('\n')
}

export function withRequestedImage(parts, question) {
  const list = Array.isArray(parts) ? parts.slice() : []
  if (!wantsGeneratedImage(question)) return list
  if (list.some((part) => part?.type === 'image')) return list
  list.push({ type: 'image', prompt: String(question || '').trim().slice(0, 1000), bytes: null, mime: '', url: '' })
  return list
}

export function splitChatGptText(text, limit = 4000) {
  const value = String(text || '').trim()
  if (!value) return []
  if (value.length <= limit) return [value]
  const chunks = []
  let rest = value
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit)
    if (cut < Math.floor(limit * 0.6)) cut = rest.lastIndexOf(' ', limit)
    if (cut < Math.floor(limit * 0.6)) cut = limit
    chunks.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) chunks.push(rest)
  return chunks.filter(Boolean)
}

export function imageDataUrl(bytes, mime) {
  if (!bytes?.length) return ''
  const type = String(mime || 'image/jpeg').split(';')[0].trim() || 'image/jpeg'
  return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
}

export async function openOpenAiPipe(pool, sender, account) {
  await pool.query(
    `INSERT INTO whatsapp_openai_pipes (sender, account)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE account = VALUES(account), connected_at = CURRENT_TIMESTAMP`,
    [sender, account],
  )
}

export async function closeOpenAiPipe(pool, sender) {
  const [result] = await pool.query('DELETE FROM whatsapp_openai_pipes WHERE sender = ?', [sender])
  return Number(result.affectedRows || 0) > 0
}

export async function openAiPipeAccount(pool, sender) {
  const [rows] = await pool.query(
    'SELECT account FROM whatsapp_openai_pipes WHERE sender = ? LIMIT 1',
    [sender],
  )
  return rows[0]?.account || ''
}
