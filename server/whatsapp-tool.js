/** Run a WhatsApp Tool call. A function inside a named library is one type of Tool. */

import { create, all } from 'mathjs'

const math = create(all, {})

const BLOCKED_FUNCTIONS = new Set([
  'compile',
  'config',
  'createunit',
  'evaluate',
  'expression',
  'factory',
  'import',
  'parse',
  'parser',
  'reviver',
  'typed',
])

const LIBRARIES = {
  'math.js': {
    name: 'Math.js',
    call(functionName, args) {
      const key = String(functionName || '').trim().toLowerCase()
      if (!key || BLOCKED_FUNCTIONS.has(key) || typeof math[key] !== 'function') {
        throw new Error(`Math.js has no callable function named ${functionName}.`)
      }
      return math[key](...args)
    },
  },
}

export function whatsAppToolUsage() {
  return [
    'Send a tool call in this form:',
    'Tool Math.js##(Sum(3,4))',
    'Function is one type of Tool. This calls a function inside that library.',
  ].join('\n')
}

function libraryKey(name) {
  return String(name || '').trim().toLowerCase()
}

function splitArgs(source) {
  const text = String(source || '').trim()
  if (!text) return []
  const args = []
  let current = ''
  let quote = ''
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quote) {
      current += char
      if (char === quote && text[i - 1] !== '\\') quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ',') {
      args.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (quote) throw new Error('A tool argument quote is not closed.')
  if (current.trim()) args.push(current.trim())
  return args.map(parseLiteral)
}

function parseLiteral(token) {
  const value = String(token || '').trim()
  if (!value) throw new Error('A tool argument is empty.')
  if (/^[-+]?\d+(\.\d+)?$/.test(value)) return Number(value)
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true'
  if (/^null$/i.test(value)) return null
  const quoted = value.match(/^(['"])(.*)\1$/)
  if (quoted) return quoted[2]
  throw new Error(`Tool arguments must be numbers, text, true, false, or null. Got ${value}.`)
}

export function readWhatsAppToolCall(text) {
  const raw = String(text || '').trim()
  if (!/^tool\b/i.test(raw)) return null
  if (/^tool[.!]?$/i.test(raw)) return { usage: true }
  const match = raw.match(/^tool\s+([A-Za-z0-9._-]+)\s*##\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)\s*\)\s*$/i)
  if (!match) return { usage: true, error: 'The tool call is not in the form Tool Math.js##(Sum(3,4)).' }
  try {
    return {
      library: match[1],
      functionName: match[2],
      args: splitArgs(match[3]),
    }
  } catch (error) {
    return { usage: true, error: error.message }
  }
}

function formatResult(value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return String(value)
  if (typeof value?.toString === 'function' && value?.isBigNumber) return value.toString()
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function runWhatsAppToolCall(text) {
  const call = readWhatsAppToolCall(text)
  if (!call) return null
  if (call.usage) {
    return [call.error, whatsAppToolUsage()].filter(Boolean).join('\n')
  }
  const library = LIBRARIES[libraryKey(call.library)]
  if (!library) {
    return `PBMP cannot call the library ${call.library}. Available library: Math.js.`
  }
  try {
    const result = library.call(call.functionName, call.args)
    const shownArgs = call.args.map((item) => (typeof item === 'string' ? JSON.stringify(item) : String(item))).join(', ')
    return [
      `${library.name} ${call.functionName}(${shownArgs})`,
      formatResult(result),
    ].join('\n')
  } catch (error) {
    return `${library.name} could not run ${call.functionName}. ${String(error?.message || error).slice(0, 180)}`
  }
}
