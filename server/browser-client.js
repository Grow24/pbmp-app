/** Optional Browser Use MCP adapter. PBMP calls it only when a URL is configured. */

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

export function browserTimeoutMs(env = process.env) {
  const raw = Number(envFirst(env, ['BROWSER_USE_TIMEOUT_MS']) || 90000)
  if (!Number.isFinite(raw) || raw < 5000) return 90000
  return Math.min(Math.round(raw), 120000)
}

export function browserConfig(env = process.env) {
  const url = envFirst(env, ['BROWSER_USE_MCP_URL']).replace(/\/$/, '')
  return {
    configured: Boolean(url),
    url,
    timeoutMs: browserTimeoutMs(env),
  }
}

export function wantsBrowserTask(message) {
  const text = String(message || '').trim().toLowerCase()
  if (!text) return false
  const opensSite = /\b(open|visit|browse)\b/.test(text) && (/https?:\/\/\S+/.test(text) || /\b(website|web page|webpage)\b/.test(text))
  const competitorPrices = /\b(competitor|competitors)\b/.test(text) && /\b(pricing|price|prices|website|site)\b/.test(text)
  return opensSite || competitorPrices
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

export async function inspectBrowser(env = process.env, fetchImpl = fetch) {
  const config = browserConfig(env)
  if (!config.configured) return { ok: false, configured: false, error: 'Browser Use is not connected' }
  const href = healthUrl(config.url)
  if (!href) return { ok: false, configured: true, url: config.url, error: 'Browser Use URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { ok: false, configured: true, url: config.url, error: body.error || `Browser Use health returned ${upstream.status}` }
    }
    return {
      ok: true,
      configured: true,
      url: config.url,
      status: body.status || 'healthy',
      allowedDomainCount: Number(body.allowed_domain_count || 0),
    }
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: false, configured: true, url: config.url, error: 'Browser Use timed out' }
    return { ok: false, configured: true, url: config.url, error: 'Browser Use is not running' }
  } finally {
    clearTimeout(timer)
  }
}

function reportText(result) {
  const parts = Array.isArray(result?.content) ? result.content : []
  return parts.map((part) => part?.text || '').filter(Boolean).join('\n').trim()
}

async function connectBrowser(url) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const parsed = new URL(url)
  const client = new Client({ name: 'pbmp-browser', version: '0.1.0' })
  if (parsed.pathname.endsWith('/sse')) {
    const { SSEClientTransport } = await import('@modelcontextprotocol/sdk/client/sse.js')
    await client.connect(new SSEClientTransport(parsed))
    return client
  }
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  await client.connect(new StreamableHTTPClientTransport(parsed))
  return client
}

function withTimeout(promise, timeoutMs, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export async function browseWebsite(task, env = process.env, callImpl = null) {
  const text = String(task || '').trim()
  if (!text) return { ok: false, error: 'A browser task is required.' }
  const config = browserConfig(env)
  if (!config.configured) {
    return {
      ok: false,
      configured: false,
      error: 'Browser Use is not connected. Set BROWSER_USE_MCP_URL to the browser MCP endpoint.',
    }
  }
  if (typeof callImpl === 'function') return callImpl(text, config)
  let client
  try {
    client = await withTimeout(connectBrowser(config.url), Math.min(config.timeoutMs, 15000), 'The browser MCP server took too long to connect.')
    const result = await withTimeout(
      client.callTool({ name: 'browse_website', arguments: { task: text } }),
      config.timeoutMs,
      'Browser Use took too long to finish.',
    )
    const report = reportText(result)
    if (result?.isError) return { ok: false, configured: true, task: text, error: report.slice(0, 500) }
    return { ok: true, configured: true, task: text, report }
  } catch (error) {
    return { ok: false, configured: true, error: error?.message || 'The browser MCP server could not be reached.' }
  } finally {
    await client?.close?.().catch(() => {})
  }
}
