/** Turn ChatGPT canvas markup, tables, and images into WhatsApp text and pictures. */

import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const RENDER_SCRIPT = path.join(ROOT, 'scripts', 'render_chatgpt_visual.py')

function runPython(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [RENDER_SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'] })
    const stdout = []
    const stderr = []
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('chatgpt_visual_timeout'))
    }, 20000)
    child.stdout.on('data', (chunk) => stdout.push(chunk))
    child.stderr.on('data', (chunk) => stderr.push(chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(Buffer.concat(stderr).toString('utf8').slice(0, 300) || `chatgpt_visual_exit_${code}`))
        return
      }
      resolve(Buffer.concat(stdout))
    })
    child.stdin.end(input)
  })
}

export function chatgptAssetId(pointer) {
  return String(pointer || '')
    .replace(/^sediment:\/\//, '')
    .replace(/\.dat$/i, '')
    .trim()
    .slice(0, 80)
}

export function sniffImageMime(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || [])
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length >= 6 && (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a')) return 'image/gif'
  return 'application/octet-stream'
}

export async function whatsAppReadyImage(bytes, mime = '') {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || [])
  const kind = mime || sniffImageMime(buf)
  if (!buf.length) return { ok: false, bytes: null, mime: '', error: 'empty_image' }
  if (kind === 'image/png' || kind === 'image/jpeg') return { ok: true, bytes: buf, mime: kind }
  try {
    const converted = await runPython(['convert'], buf)
    if (converted.length) return { ok: true, bytes: converted, mime: 'image/jpeg' }
  } catch (error) {
    return { ok: false, bytes: null, mime: '', error: error?.message || 'image_convert_failed' }
  }
  return { ok: false, bytes: null, mime: '', error: 'image_convert_failed' }
}

export async function renderChatGptVisual(spec) {
  const png = await runPython(['render'], Buffer.from(JSON.stringify(spec), 'utf8'))
  if (!png.length) throw new Error('chatgpt_visual_empty')
  return png
}

function markupAttr(attrs, name) {
  const match = String(attrs || '').match(new RegExp(`${name}="([^"]*)"`))
  return match ? match[1] : ''
}

function chartMarkdown(attrs) {
  const match = String(attrs || '').match(/content=\{(\{[\s\S]*\})\}/)
  if (!match) return ''
  try {
    const spec = JSON.parse(match[1])
    const title = spec?.meta?.title || 'Chart'
    const xKey = spec?.xKey || 'item'
    const series = Array.isArray(spec?.series) ? spec.series : []
    const headers = [xKey, ...series.map((item) => item.label || item.dataKey || 'value')]
    const rows = (Array.isArray(spec?.data) ? spec.data : []).map((row) => [
      row?.[xKey],
      ...series.map((item) => row?.[item.dataKey]),
    ])
    if (!rows.length) return title
    return `${title}\n${markdownTable(headers, rows)}`
  } catch {
    return ''
  }
}

function flattenChatGptMarkup(text) {
  return String(text || '')
    .replace(/<Chart\b([^>]*)\/>/g, (_, attrs) => chartMarkdown(attrs))
    .replace(/<Entity\b([^>]*)\/>/g, (_, attrs) => markupAttr(attrs, 'value'))
    .replace(/<Link\b([^>]*)\/>/g, (_, attrs) => markupAttr(attrs, 'title') || markupAttr(attrs, 'url'))
    .replace(/<(?:Cite|MemoryCite|AsyncImageGroup)\b[^>]*\/?>/g, '')
    .replace(/<(?:icon|divider|input)\b[^>]*\/?>/g, '')
    .replace(/<\/?(?:Entity|Link|escape|text|title|icon|row|col|divider|list|list-item|CodeBlock|badge|caption|box|grid|grid-item|table|span|checkbox|WritingBlock|label|radio-group|radio|input)\b[^>]*>/g, '')
    .replace(/<\/?[A-Z][A-Za-z0-9]*\b[^>]*\/?>/g, '')
}

function stripInlineMarkup(text) {
  return flattenChatGptMarkup(text)
    .replace(/\{#[^}]+\}/g, '')
    .replace(/\{\/each\}/g, '')
    .replace(/\{r\[\d+\]\}/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function hasChatGptCanvasMarkup(text) {
  return /<(?:box|grid|table|badge|icon|caption|Chart|Entity|Cite|Link|checkbox|WritingBlock|AsyncImageGroup|radio|input|label)\b|\{#each\b/.test(String(text || ''))
}

function parseJsonArray(source) {
  try {
    return JSON.parse(source)
  } catch {
    return null
  }
}

function extractEachArray(block) {
  const match = String(block || '').match(/\{#each\s+(\[[\s\S]*?\])\s+as\s+\w+\}/)
  if (!match) return null
  return parseJsonArray(match[1])
}

function cellText(value) {
  if (Array.isArray(value)) return value.map(cellText).filter(Boolean).join(' ')
  if (value && typeof value === 'object') {
    return stripInlineMarkup(String(value.t || value.title || value.c || value.n || value.text || ''))
  }
  return stripInlineMarkup(String(value || '').replace(/\*\*/g, ''))
}

function parseMarkdownTable(lines, start) {
  const header = lines[start]
  const divider = lines[start + 1] || ''
  if (!/^\s*\|.+\|\s*$/.test(header) || !/^\s*\|?\s*:?-{3,}/.test(divider)) return null
  const split = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cellText(cell))
  const headers = split(header)
  const rows = []
  let index = start + 2
  while (index < lines.length && /^\s*\|.+\|\s*$/.test(lines[index])) {
    rows.push(split(lines[index]))
    index += 1
  }
  if (!rows.length) return null
  return { block: { type: 'table', headers, rows }, next: index }
}

function parseChatGptTable(block) {
  const rows = extractEachArray(block)
  if (!Array.isArray(rows) || !rows.length) return null
  if (rows.every((row) => Array.isArray(row))) {
    const width = Math.max(...rows.map((row) => row.length))
    if (width === 2 && rows.every((row) => row.length === 2)) {
      return {
        type: 'table',
        headers: ['Item', 'Detail'],
        rows: rows.map((row) => [cellText(row[0]), cellText(row[1])]),
      }
    }
    return {
      type: 'table',
      headers: rows[0].map((_, index) => `Column ${index + 1}`),
      rows: rows.map((row) => row.map(cellText)),
    }
  }
  return null
}

function toneFor(text) {
  const value = String(text || '')
  if (/rgba\(37,\s*99,\s*235/.test(value) || /Perform AI Work|Intelligence/.test(value)) return 'blue'
  if (/rgba\(16,\s*185,\s*129/.test(value) || /Deliver AI Work|Agents/.test(value)) return 'green'
  if (/rgba\(147,\s*51,\s*234/.test(value) || /Manage AI Services|Admin/.test(value)) return 'purple'
  return 'slate'
}

function textsIn(block) {
  return [...String(block || '').matchAll(/<(?:title|text)\b[^>]*>([\s\S]*?)<\/(?:title|text)>/g)]
    .map((match) => stripInlineMarkup(match[1]))
    .filter(Boolean)
}

function topLevelBlocks(source, tag) {
  const text = String(source || '')
  const blocks = []
  let cursor = 0
  while (cursor < text.length) {
    const at = tagIndex(text, tag, cursor)
    if (at < 0) break
    const end = findBalanced(text, at, tag)
    if (end < 0) break
    blocks.push(text.slice(at, end))
    cursor = end
  }
  return blocks
}

function cardFromMarkup(part) {
  const texts = textsIn(part)
  if (texts.length) {
    return {
      title: texts[0],
      body: texts.slice(1).join(' '),
      tone: toneFor(part),
    }
  }
  const clean = stripInlineMarkup(part)
  if (!clean) return null
  const [title, ...rest] = clean.split('\n').map((line) => line.trim()).filter(Boolean)
  return { title, body: rest.join(' '), tone: toneFor(part) }
}

function parseCards(block) {
  const each = extractEachArray(block)
  const items = []
  if (Array.isArray(each) && each.length && each.every((row) => typeof row === 'string' || typeof row === 'number')) {
    for (const row of each) {
      items.push({ title: String(row), body: '', tone: 'slate' })
    }
  } else if (Array.isArray(each) && each.length && each.every((row) => row && typeof row === 'object' && !Array.isArray(row))) {
    for (const row of each) {
      items.push({
        title: [row.n, row.t || row.title].filter(Boolean).join(' · '),
        body: String(row.c || row.body || row.text || '').trim(),
        tone: 'slate',
      })
    }
  } else {
    const gridItems = String(block || '').split(/<grid-item\b[^>]*>/i).slice(1)
    const sourceItems = gridItems.length
      ? gridItems
      : topLevelBlocks(String(block || '').replace(/^<box\b[^>]*>/i, '').replace(/<\/box>\s*$/i, ''), 'box')
    const nestedGrid = topLevelBlocks(block, 'grid')[0]
    const nestedBoxes = nestedGrid
      ? topLevelBlocks(nestedGrid.replace(/^<grid\b[^>]*>/i, '').replace(/<\/grid>\s*$/i, ''), 'box')
      : []
    for (const part of (sourceItems.length ? sourceItems : nestedBoxes)) {
      const card = cardFromMarkup(part)
      if (card) items.push(card)
    }
  }
  if (!items.length) return null
  const titles = textsIn(block)
  const title = titles.find((item) => !items.some((card) => card.title === item || card.body === item)) || ''
  const subtitle = titles.find((item) => item !== title && !items.some((card) => card.title === item || card.body === item)) || ''
  const columnsMatch = String(block || '').match(/columns=\{(\d+)\}/)
  return {
    type: 'cards',
    title,
    subtitle,
    columns: columnsMatch ? Number(columnsMatch[1]) : Math.min(3, items.length),
    items,
  }
}

function tableTitle(block) {
  return stripInlineMarkup(String(block || '').replace(/<\/?table\b[^>]*>/gi, ''))
}

function tagIndex(source, tag, from = 0) {
  const match = new RegExp(`<${tag}(?=[\\s>/])`, 'ig')
  match.lastIndex = from
  const found = match.exec(source)
  return found ? found.index : -1
}

function findBalanced(text, start, tag) {
  const open = new RegExp(`<${tag}(?=[\\s>/])[^>]*>`, 'ig')
  const close = new RegExp(`</${tag}>`, 'ig')
  open.lastIndex = start
  const first = open.exec(text)
  if (!first || first.index !== start) return -1
  let depth = 1
  let cursor = first.index + first[0].length
  while (depth > 0 && cursor < text.length) {
    open.lastIndex = cursor
    close.lastIndex = cursor
    const nextOpen = open.exec(text)
    const nextClose = close.exec(text)
    if (!nextClose) return -1
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth += 1
      cursor = nextOpen.index + nextOpen[0].length
    } else {
      depth -= 1
      cursor = nextClose.index + nextClose[0].length
      if (depth === 0) return cursor
    }
  }
  return -1
}

export function splitChatGptVisualBlocks(text) {
  const source = String(text || '')
  const blocks = []
  let cursor = 0
  const pushText = (value) => {
    const clean = stripInlineMarkup(value)
    if (clean) blocks.push({ type: 'text', text: clean })
  }

  while (cursor < source.length) {
    const tableAt = tagIndex(source, 'table', cursor)
    const boxAt = tagIndex(source, 'box', cursor)
    const gridAt = tagIndex(source, 'grid', cursor)
    const mdMatch = source.slice(cursor).match(/^\s*\|.+\|\s*$/m)
    const mdAt = mdMatch ? cursor + mdMatch.index : -1
    const nextMarks = [tableAt, boxAt, gridAt, mdAt].filter((value) => value >= 0)
    const next = nextMarks.length ? Math.min(...nextMarks) : -1
    if (next < 0) {
      pushText(source.slice(cursor))
      break
    }
    if (next > cursor) pushText(source.slice(cursor, next))

    if (next === mdAt) {
      const lines = source.slice(next).split('\n')
      const parsed = parseMarkdownTable(lines, 0)
      if (parsed) {
        blocks.push(parsed.block)
        cursor = next + lines.slice(0, parsed.next).join('\n').length
        if (source[cursor] === '\n') cursor += 1
        continue
      }
    }

    if (next === tableAt) {
      const end = findBalanced(source, next, 'table')
      if (end > next) {
        const slice = source.slice(next, end)
        const parsed = parseChatGptTable(slice)
        if (parsed) blocks.push(parsed)
        else {
          const title = tableTitle(slice)
          if (title) blocks.push({ type: 'text', text: title })
          else pushText(slice)
        }
        cursor = end
        continue
      }
    }

    if (next === boxAt) {
      const end = findBalanced(source, next, 'box')
      if (end > next) {
        const slice = source.slice(next, end)
        const cards = /<grid\b|<grid-item\b|\{#each|<box\b/.test(slice.slice(1)) ? parseCards(slice) : null
        if (cards) blocks.push(cards)
        else pushText(slice)
        cursor = end
        continue
      }
    }

    if (next === gridAt) {
      const end = findBalanced(source, next, 'grid')
      if (end > next) {
        const slice = source.slice(next, end)
        const cards = parseCards(slice)
        if (cards) blocks.push(cards)
        else pushText(slice)
        cursor = end
        continue
      }
    }

    pushText(source[next])
    cursor = next + 1
  }
  return blocks
}

function markdownTable(headers, rows) {
  const columns = headers.map((cell) => String(cell || '').replace(/\|/g, '/'))
  return [
    `| ${columns.join(' | ')} |`,
    `| ${columns.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${columns.map((_, index) => String(row[index] || '').replace(/\|/g, '/')).join(' | ')} |`),
  ].join('\n')
}

function cardsMarkdown(block) {
  const lines = []
  if (block.title) lines.push(block.title)
  if (block.subtitle) lines.push(block.subtitle)
  if (block.columns === 2 && block.items.length === 2 && block.items.every((item) => item.body)) {
    lines.push(markdownTable(
      block.items.map((item) => item.title),
      [block.items.map((item) => item.body)],
    ))
    return lines.join('\n')
  }
  for (const item of block.items) {
    lines.push(item.body ? `- ${item.title} — ${item.body}` : `- ${item.title}`)
  }
  return lines.filter(Boolean).join('\n')
}

export function readableChatGptText(text) {
  if (!hasChatGptCanvasMarkup(text)) return String(text || '')
  return flattenChatGptMarkup(
    splitChatGptVisualBlocks(text)
      .map((block) => {
        if (block.type === 'text') return block.text
        if (block.type === 'table') return markdownTable(block.headers, block.rows)
        if (block.type === 'cards') return cardsMarkdown(block)
        return ''
      })
      .filter(Boolean)
      .join('\n\n'),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function plainChatGptText(text) {
  return splitChatGptVisualBlocks(text)
    .map((block) => {
      if (block.type === 'text') return block.text
      if (block.type === 'table') {
        return [block.headers.join(' | '), ...block.rows.map((row) => row.join(' | '))].join('\n')
      }
      if (block.type === 'cards') {
        return [
          block.title,
          block.subtitle,
          ...block.items.map((item) => `${item.title}${item.body ? ` — ${item.body}` : ''}`),
        ].filter(Boolean).join('\n')
      }
      return ''
    })
    .filter(Boolean)
    .join('\n\n')
}

export function plainChatGptMessage(message) {
  const parts = Array.isArray(message?.parts) ? message.parts : []
  if (!parts.length) return plainChatGptText(message?.text || '')
  return parts
    .map((part) => (part?.type === 'image' ? '[image]' : plainChatGptText(part?.text || '')))
    .filter(Boolean)
    .join('\n')
}
