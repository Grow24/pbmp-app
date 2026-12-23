/** Optional GPT Researcher MCP adapter. PBMP calls it only when a URL is configured. */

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

export function researcherTimeoutMs(env = process.env) {
  const raw = Number(envFirst(env, ['GPT_RESEARCHER_TIMEOUT_MS']) || 90000)
  if (!Number.isFinite(raw) || raw < 5000) return 90000
  return Math.min(Math.round(raw), 120000)
}

export function researcherConfig(env = process.env) {
  const url = envFirst(env, ['GPT_RESEARCHER_MCP_URL']).replace(/\/$/, '')
  return {
    configured: Boolean(url),
    url,
    timeoutMs: researcherTimeoutMs(env),
  }
}

export function pickResearchTool(names) {
  const list = Array.isArray(names) ? names : []
  for (const preferred of ['deep_research', 'quick_search']) {
    if (list.includes(preferred)) return preferred
  }
  return list.find((name) => /research|query|search/i.test(name)) || list[0] || ''
}

export function wantsWebResearch(message) {
  const text = String(message || '').trim().toLowerCase()
  if (!text) return false
  if ([
    'on the web',
    'from the web',
    'web search',
    'search the web',
    'latest news',
    'current news',
    'cited report',
    'gpt researcher',
  ].some((hint) => text.includes(hint))) {
    return true
  }
  return text.includes('research') && !['policy', 'manual', 'knowledge', 'stored'].some((word) => text.includes(word))
}

export function researchQuery(topic, now = new Date()) {
  const text = String(topic || '').trim()
  if (!text) return ''
  if (/\b(latest|current|today|recent|this year)\b/i.test(text) && !/\b20\d{2}\b/.test(text)) {
    return `${text} ${now.getFullYear()}`
  }
  return text
}

export function researchArguments(tool, query) {
  if (tool === 'deep_research' || tool === 'quick_search' || tool === 'write_report') {
    return { query }
  }
  return { query, topic: query }
}

function parseJsonReport(text) {
  const raw = String(text || '').trim()
  if (!raw.startsWith('{') && !raw.startsWith('[')) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function sourceLine(source, index) {
  if (typeof source === 'string') return `${index}. ${source}`
  if (!source || typeof source !== 'object') return ''
  const title = String(source.title || source.name || '').trim()
  const url = String(source.url || source.href || source.link || '').trim()
  const snippet = String(source.snippet || source.body || source.content || '').trim()
  const label = [title, url].filter(Boolean).join(' — ')
  if (label && snippet) return `${index}. ${label}\n${snippet}`
  return label || snippet ? `${index}. ${label || snippet}` : ''
}

export function formatResearchPayload(payload) {
  if (!payload || typeof payload !== 'object') return ''
  if (Array.isArray(payload)) {
    return payload.map((item, index) => sourceLine(item, index + 1)).filter(Boolean).join('\n')
  }
  if (payload.status === 'error') return String(payload.message || payload.error || 'GPT Researcher failed.')
  const nested = payload.data && typeof payload.data === 'object' ? payload.data : payload
  if (nested.status === 'error') return String(nested.message || nested.error || 'GPT Researcher failed.')
  const lines = []
  const query = String(nested.query || payload.query || '').trim()
  if (query) lines.push(`Query: ${query}`)
  const report = String(nested.report || nested.context || '')
    .replace(/^Source:\s*None\s*$/gim, '')
    .replace(/^Title:\s*None\s*$/gim, '')
    .replace(/\s+Source:\s*None\b/gi, '')
    .replace(/\s+Title:\s*None\b/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (report) lines.push(report)
  const results = Array.isArray(nested.search_results) ? nested.search_results : []
  if (results.length) {
    lines.push('Search results:')
    results.forEach((item, index) => {
      const line = sourceLine(item, index + 1)
      if (line) lines.push(line)
    })
  }
  const urls = Array.isArray(nested.source_urls) ? nested.source_urls.filter(Boolean) : []
  const sources = Array.isArray(nested.sources) ? nested.sources : []
  if (urls.length || sources.length) {
    lines.push('Sources:')
    if (sources.length) {
      sources.forEach((item, index) => {
        const line = sourceLine(item, index + 1)
        if (line) lines.push(line)
      })
    } else {
      urls.forEach((url, index) => lines.push(`${index + 1}. ${url}`))
    }
  }
  return lines.join('\n\n').trim()
}

export function researchReportText(result) {
  const parts = Array.isArray(result?.content) ? result.content : []
  const text = parts.map((part) => part?.text || '').filter(Boolean).join('\n').trim()
  const parsed = result?.structuredContent || parseJsonReport(text)
  const formatted = formatResearchPayload(parsed)
  if (formatted) return formatted
  if (text) return text
  if (result?.structuredContent) return JSON.stringify(result.structuredContent)
  return JSON.stringify(result ?? '')
}

function healthUrl(mcpUrl) {
  try {
    const parsed = new URL(mcpUrl)
    parsed.pathname = '/health'
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

export async function inspectResearcher(env = process.env, fetchImpl = fetch) {
  const config = researcherConfig(env)
  if (!config.configured) return { ok: false, configured: false, error: 'GPT Researcher is not connected' }
  const href = healthUrl(config.url)
  if (!href) return { ok: false, configured: true, url: config.url, error: 'GPT Researcher URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { ok: false, configured: true, url: config.url, error: body.error || `Researcher health returned ${upstream.status}` }
    }
    return { ok: true, configured: true, url: config.url, status: body.status || 'healthy' }
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: false, configured: true, url: config.url, error: 'GPT Researcher timed out' }
    return { ok: false, configured: true, url: config.url, error: 'GPT Researcher is not running' }
  } finally {
    clearTimeout(timer)
  }
}

async function connectResearcher(url) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const parsed = new URL(url)
  const client = new Client({ name: 'pbmp-research', version: '0.1.0' })
  if (parsed.pathname.endsWith('/sse')) {
    const { SSEClientTransport } = await import('@modelcontextprotocol/sdk/client/sse.js')
    const transport = new SSEClientTransport(parsed)
    await client.connect(transport)
    return client
  }
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  const transport = new StreamableHTTPClientTransport(parsed)
  await client.connect(transport)
  return client
}

function withTimeout(promise, timeoutMs, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function callResearchTool(client, tool, query, timeoutMs) {
  const result = await withTimeout(
    client.callTool({ name: tool, arguments: researchArguments(tool, query) }),
    timeoutMs,
    'GPT Researcher took too long to finish.',
  )
  return { tool, result, report: researchReportText(result) }
}

export async function researchTopic(topic, env = process.env, callImpl = null) {
  const query = researchQuery(topic)
  if (!query) return { ok: false, error: 'A research topic is required.' }
  const config = researcherConfig(env)
  if (!config.configured) {
    return {
      ok: false,
      configured: false,
      error: 'GPT Researcher is not connected. Set GPT_RESEARCHER_MCP_URL to the researcher MCP endpoint.',
    }
  }
  if (typeof callImpl === 'function') return callImpl(query, config)
  let client
  try {
    client = await withTimeout(connectResearcher(config.url), Math.min(config.timeoutMs, 15000), 'The researcher MCP server took too long to connect.')
    const listed = await client.listTools()
    const names = (listed.tools || []).map((tool) => tool.name)
    const parts = []
    const used = []
    if (names.includes('quick_search')) {
      const quick = await callResearchTool(client, 'quick_search', query, Math.min(config.timeoutMs, 30000))
      if (!quick.result?.isError && quick.report) {
        parts.push(`Current search:\n${quick.report}`)
        used.push('quick_search')
      }
    }
    const deepName = names.includes('deep_research') ? 'deep_research' : ''
    if (deepName) {
      const deep = await callResearchTool(client, deepName, query, config.timeoutMs)
      if (deep.result?.isError && !parts.length) {
        return { ok: false, configured: true, tool: deepName, topic: query, error: deep.report.slice(0, 500) }
      }
      if (!deep.result?.isError && deep.report) {
        parts.push(`Deep research:\n${deep.report}`)
        used.push(deepName)
      }
    }
    if (!parts.length) {
      const tool = pickResearchTool(names)
      if (!tool) return { ok: false, configured: true, error: 'The researcher MCP server exposed no tools.' }
      const fallback = await callResearchTool(client, tool, query, config.timeoutMs)
      if (fallback.result?.isError) return { ok: false, configured: true, tool, topic: query, error: fallback.report.slice(0, 500) }
      return { ok: true, configured: true, tool, topic: query, report: fallback.report }
    }
    return { ok: true, configured: true, tool: used.join('+'), topic: query, report: parts.join('\n\n') }
  } catch (error) {
    return { ok: false, configured: true, error: error?.message || 'The researcher MCP server could not be reached.' }
  } finally {
    await client?.close?.().catch(() => {})
  }
}
