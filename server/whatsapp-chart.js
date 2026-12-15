/** PNG charts drawn from stored figures. Meta fetches carousel images by public URL. */
import { randomUUID } from 'node:crypto'
import { deflateSync } from 'node:zlib'

const charts = new Map()
const CHART_MS = 15 * 60 * 1000
const CHART_LIMIT = 200

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c
}

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const FONT = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00100', '01000', '10000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
}

function canvas(width, height, color) {
  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = color[0]
    rgba[i * 4 + 1] = color[1]
    rgba[i * 4 + 2] = color[2]
    rgba[i * 4 + 3] = 255
  }
  return rgba
}

function fillRect(rgba, width, height, x, y, w, h, color) {
  const x0 = Math.max(0, Math.floor(x))
  const y0 = Math.max(0, Math.floor(y))
  const x1 = Math.min(width, Math.floor(x + w))
  const y1 = Math.min(height, Math.floor(y + h))
  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) {
      const at = (py * width + px) * 4
      rgba[at] = color[0]
      rgba[at + 1] = color[1]
      rgba[at + 2] = color[2]
      rgba[at + 3] = 255
    }
  }
}

function drawText(rgba, width, height, text, x, y, scale, color) {
  const label = String(text || '').toUpperCase()
  let cursor = x
  for (const char of label) {
    const glyph = FONT[char] || FONT['-']
    for (let row = 0; row < glyph.length; row += 1) {
      for (let col = 0; col < glyph[row].length; col += 1) {
        if (glyph[row][col] === '1') {
          fillRect(rgba, width, height, cursor + col * scale, y + row * scale, scale, scale, color)
        }
      }
    }
    cursor += 6 * scale
  }
}

function figure(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return ''
  return String(number)
}

export function projectChartPng({ projectId, budget, actual, currency }) {
  const width = 640
  const height = 360
  const rgba = canvas(width, height, [246, 247, 244])
  const budgetValue = Number(budget)
  const actualValue = Number(actual)
  const peak = Math.max(budgetValue, actualValue, 1)
  const base = 280
  const maxBar = 180
  const budgetHeight = Math.max(4, Math.round((budgetValue / peak) * maxBar))
  const actualHeight = Math.max(4, Math.round((actualValue / peak) * maxBar))
  fillRect(rgba, width, height, 120, base - budgetHeight, 120, budgetHeight, [46, 92, 138])
  fillRect(rgba, width, height, 380, base - actualHeight, 120, actualHeight, [176, 84, 52])
  const ink = [32, 36, 40]
  drawText(rgba, width, height, `PROJECT ${projectId || ''}`, 24, 18, 3, ink)
  drawText(rgba, width, height, 'BUDGET', 128, 292, 2, ink)
  drawText(rgba, width, height, 'ACTUAL', 392, 292, 2, ink)
  drawText(rgba, width, height, figure(budgetValue), 120, base - budgetHeight - 22, 2, ink)
  drawText(rgba, width, height, figure(actualValue), 380, base - actualHeight - 22, 2, ink)
  if (currency) drawText(rgba, width, height, String(currency), 24, 330, 2, ink)
  return encodePng(width, height, rgba)
}

export function figureChartPng({ title, bars, currency }) {
  const width = 640
  const height = 360
  const rgba = canvas(width, height, [246, 247, 244])
  const ready = (Array.isArray(bars) ? bars : [])
    .map((bar) => ({ label: String(bar?.label || '').slice(0, 12), value: Number(bar?.value) }))
    .filter((bar) => bar.label && Number.isFinite(bar.value))
    .slice(0, 6)
  const peak = Math.max(...ready.map((bar) => Math.abs(bar.value)), 1)
  const base = 280
  const maxBar = 170
  const slot = ready.length ? Math.floor(560 / ready.length) : 560
  const barWidth = Math.max(28, Math.min(90, slot - 24))
  const ink = [32, 36, 40]
  const colors = [[46, 92, 138], [176, 84, 52], [46, 120, 92], [120, 84, 140], [160, 120, 48], [70, 100, 120]]
  drawText(rgba, width, height, String(title || 'STORED').slice(0, 28), 24, 18, 3, ink)
  ready.forEach((bar, index) => {
    const barHeight = Math.max(4, Math.round((Math.abs(bar.value) / peak) * maxBar))
    const x = 40 + index * slot + Math.floor((slot - barWidth) / 2)
    fillRect(rgba, width, height, x, base - barHeight, barWidth, barHeight, colors[index % colors.length])
    drawText(rgba, width, height, figure(bar.value).slice(0, 10), x, Math.max(48, base - barHeight - 22), 2, ink)
    drawText(rgba, width, height, bar.label, x, 292, 2, ink)
  })
  if (currency) drawText(rgba, width, height, String(currency).slice(0, 12), 24, 330, 2, ink)
  return encodePng(width, height, rgba)
}

function sampleCard(lines, accent) {
  const width = 640
  const height = 420
  const rgba = canvas(width, height, [246, 247, 244])
  fillRect(rgba, width, height, 0, 0, width, 18, accent)
  const ink = [32, 36, 40]
  lines.forEach((line, index) => {
    drawText(rgba, width, height, line, 28, 48 + index * 42, index === 0 ? 3 : 2, ink)
  })
  return encodePng(width, height, rgba)
}

export function sampleProductPng() {
  return sampleCard([
    'SAMPLE',
    'PBMP-CORE',
    'STORED DEMO PRODUCT',
    'NOT A LIVE PHOTO',
    'WHATSAPP IMAGE TRIAL',
  ], [46, 92, 138])
}

export function sampleReceiptPng() {
  return sampleCard([
    'SAMPLE RECEIPT',
    'NOT A LIVE RECEIPT',
    'UNIT A-101',
    'AMOUNT 2500 INR',
    'PAID ON 2026-09-05',
    'STORED DEMO PAYMENT',
  ], [176, 84, 52])
}

/** Preview of the PBMP workbench layout. The image itself is not clickable. */
export function dashboardPreviewPng() {
  const width = 720
  const height = 420
  const rgba = canvas(width, height, [245, 247, 250])
  const ink = [32, 36, 40]
  const muted = [82, 96, 110]
  const sidebar = [31, 79, 134]
  fillRect(rgba, width, height, 0, 0, width, 36, sidebar)
  drawText(rgba, width, height, 'PBMP WORKBENCH PREVIEW', 20, 10, 2, [255, 255, 255])
  fillRect(rgba, width, height, 0, 36, 180, height - 36, [226, 232, 240])
  drawText(rgba, width, height, 'SLIDER', 24, 56, 2, ink)
  drawText(rgba, width, height, 'MENU 1', 24, 108, 2, muted)
  drawText(rgba, width, height, 'MENU 2', 24, 148, 2, muted)
  drawText(rgba, width, height, 'MENU 3', 24, 188, 2, muted)
  fillRect(rgba, width, height, 180, 36, width - 180, height - 36, [255, 255, 255])
  drawText(rgba, width, height, 'CANVAS', 220, 72, 3, ink)
  drawText(rgba, width, height, 'DEFAULT PAGE', 220, 130, 2, muted)
  drawText(rgba, width, height, 'NOT CLICKABLE', 220, 180, 2, muted)
  drawText(rgba, width, height, 'OPEN DASHBOARD', 220, 240, 2, sidebar)
  drawText(rgba, width, height, 'FOR REAL CONTROL', 220, 280, 2, sidebar)
  return encodePng(width, height, rgba)
}

function wrapLabel(text, width) {
  const words = String(text || '').toUpperCase().split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= width) current = next
    else {
      if (current) lines.push(current)
      current = word.slice(0, width)
    }
  }
  if (current) lines.push(current)
  return lines.slice(0, 2)
}

export function cardChartPng(title, detail) {
  const width = 480
  const height = 280
  const rgba = canvas(width, height, [246, 247, 244])
  fillRect(rgba, width, height, 0, 0, width, 16, [46, 92, 138])
  const lines = wrapLabel(title, 22)
  lines.forEach((line, index) => {
    drawText(rgba, width, height, line, 24, 40 + index * 32, 3, [32, 36, 40])
  })
  drawText(rgba, width, height, String(detail || '').replace(/,/g, ' ').slice(0, 32), 24, 130, 2, [70, 76, 82])
  return encodePng(width, height, rgba)
}

export function rememberChart(png) {
  const now = Date.now()
  for (const [id, row] of charts) {
    if (now - row.at > CHART_MS) charts.delete(id)
  }
  while (charts.size >= CHART_LIMIT) {
    const oldest = charts.keys().next().value
    charts.delete(oldest)
  }
  const id = randomUUID()
  charts.set(id, { png, at: now })
  return id
}

export function readChart(id) {
  const key = String(id || '').trim()
  const row = charts.get(key)
  if (!row) return null
  if (Date.now() - row.at > CHART_MS) {
    charts.delete(key)
    return null
  }
  return row.png
}

export function chartUrl(id) {
  return `https://www.pbmp.grow24.ai/api/channels/whatsapp/charts/${id}`
}
