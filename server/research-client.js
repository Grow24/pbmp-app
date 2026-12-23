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

export function researcherConfig(env = process.env) {
  const url = envFirst(env, ['GPT_RESEARCHER_MCP_URL']).replace(/\/$/, '')
  return {
    configured: Boolean(url),
    url,
    timeoutMs: 20000,
  }
}

export async function researchTopic(topic, env = process.env, callImpl = null) {
  const query = String(topic || '').trim()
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
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  const client = new Client({ name: 'pbmp-research', version: '0.1.0' })
  const transport = new StreamableHTTPClientTransport(new URL(config.url))
  try {
    await client.connect(transport)
    const listed = await client.listTools()
    const names = (listed.tools || []).map((tool) => tool.name)
    const tool = names.find((name) => /research|query|search/i.test(name)) || names[0]
    if (!tool) return { ok: false, configured: true, error: 'The researcher MCP server exposed no tools.' }
    const result = await client.callTool({ name: tool, arguments: { query, topic: query } })
    const text = (result.content || []).map((part) => part?.text || '').filter(Boolean).join('\n').trim()
    return { ok: true, configured: true, tool, topic: query, report: text || JSON.stringify(result) }
  } catch (error) {
    return { ok: false, configured: true, error: error?.message || 'The researcher MCP server could not be reached.' }
  } finally {
    await client.close().catch(() => {})
  }
}
