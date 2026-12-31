/** Channel calls into the PBMP Agent service. A slow or missing agent must not freeze chat. */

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

export function agentTimeoutMs(env = process.env) {
  const raw = Number(envFirst(env, ['PBMP_AGENT_TIMEOUT_MS']) || 30000)
  if (!Number.isFinite(raw) || raw < 1000) return 30000
  return Math.min(Math.round(raw), 60000)
}

export async function inspectAgent(env = process.env, fetchImpl = fetch) {
  const base = (envFirst(env, ['PBMP_AGENT_URL']) || 'http://127.0.0.1:8091').replace(/\/$/, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(`${base}/health`, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) return { ok: false, url: base, error: body.detail || body.error || `Agent health returned ${upstream.status}` }
    return { ok: true, url: base, version: body.version || '', llm_mode: body.llm_mode || '', agents: body.agents || [] }
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: false, url: base, error: 'PBMP agent service timed out' }
    return { ok: false, url: base, error: 'PBMP agent service is not running' }
  } finally {
    clearTimeout(timer)
  }
}

export function harnessTimeoutMs(env = process.env) {
  const raw = Number(envFirst(env, ['PBMP_HARNESS_TIMEOUT_MS']) || 90000)
  if (!Number.isFinite(raw) || raw < 5000) return 90000
  return Math.min(Math.round(raw), 120000)
}

export async function askHarness(message, threadId, userId, env = process.env, fetchImpl = fetch) {
  const token = envFirst(env, ['PBMP_AGENT_TOKEN'])
  const base = (envFirst(env, ['PBMP_AGENT_URL']) || 'http://127.0.0.1:8091').replace(/\/$/, '')
  if (!token) return { status: 503, body: { handled: false, error: 'PBMP_AGENT_TOKEN is not set' } }
  const channelUser = String(userId || envFirst(env, ['PBMP_CHANNEL_USER_ID']) || 'desktop').trim()
  const timeout = harnessTimeoutMs(env)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const upstream = await fetchImpl(`${base}/harness`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message,
        user_id: channelUser,
        thread_id: threadId || channelUser,
      }),
      signal: controller.signal,
    })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { status: upstream.status, body: { handled: false, error: body.detail || body.error || 'Harness request failed' } }
    }
    return { status: 200, body: { ...body, handled: true } }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { status: 504, body: { handled: false, error: 'PBMP main agent timed out' } }
    }
    return { status: 503, body: { handled: false, error: 'PBMP agent service is not running' } }
  } finally {
    clearTimeout(timer)
  }
}

export async function askAgent(message, threadId, userId, env = process.env, fetchImpl = fetch) {
  const token = envFirst(env, ['PBMP_AGENT_TOKEN'])
  const base = (envFirst(env, ['PBMP_AGENT_URL']) || 'http://127.0.0.1:8091').replace(/\/$/, '')
  if (!token) return { status: 503, body: { handled: false, error: 'PBMP_AGENT_TOKEN is not set' } }
  const channelUser = String(userId || envFirst(env, ['PBMP_CHANNEL_USER_ID']) || 'desktop').trim()
  const timeout = agentTimeoutMs(env)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const upstream = await fetchImpl(`${base}/intentions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message,
        user_id: channelUser,
        society_id: envFirst(env, ['PBMP_CHANNEL_SOCIETY_ID']) || 'local',
        thread_id: threadId || channelUser,
      }),
      signal: controller.signal,
    })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { status: upstream.status, body: { handled: false, error: body.detail || body.error || 'Agent request failed' } }
    }
    return { status: 200, body }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { status: 504, body: { handled: false, error: 'PBMP agent service timed out' } }
    }
    return { status: 503, body: { handled: false, error: 'PBMP agent service is not running' } }
  } finally {
    clearTimeout(timer)
  }
}
