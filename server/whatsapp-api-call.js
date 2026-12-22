/** WhatsApp calls a configured provider API and returns the requested response keys. */

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal)$/i
const PRIVATE_IP = /^(127\.|10\.|192\.168\.|169\.254\.|0\.|::1$|fc|fd|fe80:)/i

const BUILTIN_PROVIDERS = {
  openai: {
    name: 'OpenAI',
    base: 'https://api.openai.com',
    hosts: ['api.openai.com'],
    keyNames: ['OPENAI_ADMIN_KEY', 'OPENAI_API_KEY', 'AI_API_KEY'],
    auth: 'bearer',
    aliases: {
      'billing/credit_grants': '/v1/dashboard/billing/credit_grants',
      'billing/credit-grants': '/v1/dashboard/billing/credit_grants',
      'dashboard/billing/credit_grants': '/v1/dashboard/billing/credit_grants',
      'v1/dashboard/billing/credit_grants': '/v1/dashboard/billing/credit_grants',
    },
  },
  anthropic: {
    name: 'Anthropic',
    base: 'https://api.anthropic.com',
    hosts: ['api.anthropic.com'],
    keyNames: ['ANTHROPIC_API_KEY'],
    auth: 'anthropic',
    aliases: {},
  },
  openrouter: {
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api',
    hosts: ['openrouter.ai'],
    keyNames: ['OPENROUTER_API_KEY'],
    auth: 'bearer',
    aliases: {},
  },
  groq: {
    name: 'Groq',
    base: 'https://api.groq.com/openai',
    hosts: ['api.groq.com'],
    keyNames: ['GROQ_API_KEY'],
    auth: 'bearer',
    aliases: {},
  },
  gemini: {
    name: 'Gemini',
    base: 'https://generativelanguage.googleapis.com',
    hosts: ['generativelanguage.googleapis.com'],
    keyNames: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    auth: 'query-key',
    aliases: {},
  },
}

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

function providerKey(name) {
  return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

export function listApiProviders(env = process.env) {
  const providers = { ...BUILTIN_PROVIDERS }
  const extra = String(env.PBMP_API_PROVIDERS || '')
    .split(',')
    .map((item) => providerKey(item))
    .filter(Boolean)
  for (const key of extra) {
    const prefix = `PBMP_API_${key.toUpperCase()}_`
    const base = envFirst(env, [`${prefix}BASE`])
    const hosts = envFirst(env, [`${prefix}HOSTS`])
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
    if (!base || !hosts.length) continue
    providers[key] = {
      name: key,
      base,
      hosts,
      keyNames: [`${prefix}KEY`],
      auth: envFirst(env, [`${prefix}AUTH`]) || 'bearer',
      aliases: {},
    }
  }
  return providers
}

function extractBraceGroups(text) {
  const groups = []
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== '{') continue
    let depth = 0
    let inString = false
    let escaped = false
    const start = index
    for (; index < text.length; index += 1) {
      const char = text[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') inString = true
      else if (char === '{') depth += 1
      else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          groups.push({ start, end: index, raw: text.slice(start, index + 1) })
          break
        }
      }
    }
  }
  return groups
}

export function parseLooseObject(raw) {
  const text = String(raw || '').trim()
  if (!text || text === '{}') return {}
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    // WhatsApp text often uses bare keys such as {credit_summary}.
  }
  const inner = text.startsWith('{') && text.endsWith('}') ? text.slice(1, -1).trim() : text
  if (!inner) return {}
  if (!inner.includes(':')) {
    const keys = inner.split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
    return Object.fromEntries(keys.map((key) => [key, true]))
  }
  const quoted = `{${inner}}`.replace(/([{,]\s*)([A-Za-z_][\w.]*)\s*:/g, '$1"$2":')
  const parsed = JSON.parse(quoted)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Input and output must be key-value pairs in curly braces.')
  }
  return parsed
}

export function readWhatsAppApiCall(text, env = process.env) {
  const source = String(text || '').trim()
  if (!source.includes('{')) return null
  const groups = extractBraceGroups(source)
  if (!groups.length) return null
  const head = source.slice(0, groups[0].start).trim()
  const parts = head.split(/\s+/).filter(Boolean)
  if (parts.length < 2) return null
  const providers = listApiProviders(env)
  const providerId = providerKey(parts[0])
  if (!providers[providerId]) return null
  const api = parts.slice(1).join(' ').trim()
  if (!api) return null
  try {
    return {
      providerId,
      provider: providers[providerId],
      api,
      input: parseLooseObject(groups[0].raw),
      output: groups[1] ? parseLooseObject(groups[1].raw) : null,
    }
  } catch {
    return {
      providerId,
      provider: providers[providerId],
      api,
      error: 'Input and output must be key-value pairs in curly braces.',
    }
  }
}

function openAiPath(api, provider) {
  const clean = String(api || '').trim().replace(/^\/+/, '')
  const alias = provider.aliases?.[clean.toLowerCase()]
  if (alias) return alias
  if (/^https?:\/\//i.test(api)) return api
  if (clean.startsWith('v1/')) return `/${clean}`
  return `/v1/${clean}`
}

function joinUrl(base, path) {
  if (/^https?:\/\//i.test(path)) return path
  return `${String(base || '').replace(/\/+$/, '')}/${String(path || '').replace(/^\/+/, '')}`
}

function hostAllowed(hostname, provider) {
  const host = String(hostname || '').toLowerCase()
  return provider.hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
}

function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase()
  return PRIVATE_HOST.test(host) || PRIVATE_IP.test(host)
}

export function resolveApiUrl(call) {
  const path = call.providerId === 'openai' ? openAiPath(call.api, call.provider) : call.api
  const url = new URL(joinUrl(call.provider.base, path))
  if (url.protocol !== 'https:') throw new Error('Only https API links can be called.')
  if (isPrivateHost(url.hostname) || !hostAllowed(url.hostname, call.provider)) {
    throw new Error(`${call.provider.name} can call only its own API host.`)
  }
  return url
}

function requestMethod(input, url) {
  const method = String(input?.method || input?._method || '').trim().toUpperCase()
  if (method) return method
  if (url.pathname.includes('/dashboard/billing/')) return 'GET'
  return Object.keys(input || {}).length ? 'POST' : 'GET'
}

function cleanInput(input) {
  const next = { ...(input || {}) }
  delete next.method
  delete next._method
  return next
}

function authHeaders(provider, key) {
  if (provider.auth === 'anthropic') {
    return {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }
  }
  if (provider.auth === 'query-key') return {}
  return { Authorization: `Bearer ${key}` }
}

function redact(text) {
  return String(text || '')
    .replace(/(sk-|rk-|key-|Bearer\s+)[A-Za-z0-9._-]{8,}/gi, '$1[hidden]')
    .slice(0, 500)
}

function readPath(source, path) {
  return String(path || '').split('.').reduce((value, key) => {
    if (value == null || typeof value !== 'object') return undefined
    return value[key]
  }, source)
}

function creditSummary(payload) {
  if (!payload || typeof payload !== 'object') return null
  const summary = {}
  for (const key of ['total_available', 'total_granted', 'total_used', 'credit_summary']) {
    if (payload[key] != null) summary[key] = payload[key]
  }
  return Object.keys(summary).length ? summary : null
}

export function pickApiOutput(payload, output) {
  if (!output) return payload
  const picked = {}
  const missing = []
  for (const key of Object.keys(output)) {
    if (key === 'credit_summary') {
      const summary = readPath(payload, key) ?? creditSummary(payload)
      if (summary == null) missing.push(key)
      else picked[key] = summary
      continue
    }
    const value = readPath(payload, key)
    if (value === undefined) missing.push(key)
    else picked[key] = value
  }
  return { picked, missing }
}

function formatPayload(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  if (text.length <= 3500) return text
  return `${text.slice(0, 3500)}\nThe rest of the API response was left out because the WhatsApp reply is too long.`
}

export function formatApiCallReply(call, result) {
  const title = `${call.provider.name} ${call.api}`
  if (!result.ok) {
    return [
      title,
      `Status: ${result.status || 'no response'}`,
      result.error || 'The API did not return this result.',
    ].join('\n')
  }
  const lines = [title, `Status: ${result.status}`]
  if (!call.output) {
    lines.push(formatPayload(result.payload))
    return lines.join('\n')
  }
  const selected = pickApiOutput(result.payload, call.output)
  lines.push(formatPayload(selected.picked))
  if (selected.missing.length) {
    const available = result.payload && typeof result.payload === 'object'
      ? Object.keys(result.payload).slice(0, 20).join(', ')
      : ''
    lines.push(`These output keys were not in the API response: ${selected.missing.join(', ')}.`)
    if (available) lines.push(`Available keys: ${available}.`)
  }
  return lines.join('\n')
}

export async function runWhatsAppApiCall(call, env = process.env, fetchImpl = fetch) {
  if (call.error) return { ok: false, status: 0, error: call.error, payload: null }
  const key = String(call.configKey || '').trim() || envFirst(env, call.provider.keyNames)
  if (!key) {
    return {
      ok: false,
      status: 0,
      error: `${call.provider.name} key is not set on this server.`,
      payload: null,
    }
  }
  let url
  try {
    url = resolveApiUrl(call)
  } catch (error) {
    return { ok: false, status: 0, error: error.message, payload: null }
  }
  const input = cleanInput(call.input)
  const method = requestMethod(call.input, url)
  if (call.provider.auth === 'query-key') url.searchParams.set('key', key)
  const headers = {
    Accept: 'application/json',
    ...authHeaders(call.provider, key),
  }
  const init = {
    method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(25000),
  }
  if (method === 'GET' || method === 'HEAD') {
    for (const [name, value] of Object.entries(input)) {
      if (value == null || typeof value === 'object') continue
      url.searchParams.set(name, String(value))
    }
  } else {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(input)
  }
  try {
    const response = await fetchImpl(url, init)
    if (response.status >= 300 && response.status < 400) {
      return { ok: false, status: response.status, error: 'The API redirect was not followed.', payload: null }
    }
    const text = await response.text()
    let payload = text
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    if (!response.ok) {
      const message = payload && typeof payload === 'object'
        ? (payload.error?.message || payload.error || payload.message || text)
        : text
      return { ok: false, status: response.status, error: redact(message) || 'The API did not return this result.', payload }
    }
    return { ok: true, status: response.status, error: null, payload }
  } catch (error) {
    return { ok: false, status: 0, error: redact(error?.message || 'The API call failed.'), payload: null }
  }
}

export function applyStoredApiConfig(call, stored) {
  if (!call || call.error) return call
  const config = stored && typeof stored === 'object' ? stored : {}
  const input = { ...(config.input || {}), ...(call.input || {}) }
  return {
    ...call,
    input,
    configKey: String(config.key || '').trim(),
  }
}

export async function answerWhatsAppApiCall(text, env = process.env, fetchImpl = fetch, stored = {}) {
  const call = applyStoredApiConfig(readWhatsAppApiCall(text, env), stored)
  if (!call) return null
  const result = await runWhatsAppApiCall(call, env, fetchImpl)
  return formatApiCallReply(call, result)
}
