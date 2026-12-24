/** Optional OpenHands REST adapter. PBMP calls it only when a URL is configured. */

const BLOCKED_TASK = /\b(password|passcode|api[_-]?key|secret|credential|\.env|ssh|docker\.sock|private key)\b/i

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

export function openhandsTimeoutMs(env = process.env) {
  const raw = Number(envFirst(env, ['OPENHANDS_TIMEOUT_MS']) || 120000)
  if (!Number.isFinite(raw) || raw < 5000) return 120000
  return Math.min(Math.round(raw), 180000)
}

export function openhandsConfig(env = process.env) {
  const url = envFirst(env, ['OPENHANDS_URL']).replace(/\/$/, '')
  return {
    configured: Boolean(url),
    url,
    timeoutMs: openhandsTimeoutMs(env),
    sessionKey: envFirst(env, ['OPENHANDS_SESSION_KEY']),
    apiKey: envFirst(env, ['OPENAI_API_KEY', 'AI_API_KEY', 'LLM_API_KEY']),
    model: envFirst(env, ['OPENHANDS_MODEL']) || 'openai/gpt-4o-mini',
    workspace: envFirst(env, ['OPENHANDS_WORKSPACE']) || '/workspace/project',
    maxIterations: Math.max(1, Math.min(Number(envFirst(env, ['OPENHANDS_MAX_ITERATIONS']) || 12) || 12, 20)),
  }
}

export function wantsCodeTask(message) {
  const text = String(message || '').trim().toLowerCase()
  if (!text) return false
  if (/\b(openhands|software engineering agent)\b/.test(text)) return true
  const failedTests = /\b(failed tests?|failing tests?|unit tests?)\b/.test(text)
  const pythonService = /\b(python service|python_service|calc\.py)\b/.test(text)
  const proposeFix = /\b(propose a fix|fix the (bug|test|tests)|investigate the failed)\b/.test(text)
  const codeWork = /\b(debug|refactor|patch)\b/.test(text) && /\b(code|function|service|test|python)\b/.test(text)
  return (failedTests && (pythonService || proposeFix || /\binvestigate\b/.test(text)))
    || (pythonService && proposeFix)
    || codeWork
}

export function rejectCodeTask(task) {
  const text = String(task || '').trim()
  if (!text) return 'A code task is required.'
  if (BLOCKED_TASK.test(text)) {
    return 'OpenHands will not read secrets, passwords, API keys, or host credentials.'
  }
  return ''
}

function healthUrl(baseUrl) {
  try {
    const parsed = new URL(baseUrl)
    parsed.pathname = '/health'
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

function authHeaders(config) {
  const headers = { Accept: 'application/json' }
  if (config.sessionKey) headers['X-Session-API-Key'] = config.sessionKey
  return headers
}

function redact(text) {
  return String(text || '')
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
}

export async function inspectOpenHands(env = process.env, fetchImpl = fetch) {
  const config = openhandsConfig(env)
  if (!config.configured) return { ok: false, configured: false, error: 'OpenHands is not connected' }
  const href = healthUrl(config.url)
  if (!href) return { ok: false, configured: true, url: config.url, error: 'OpenHands URL is not valid' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)
  try {
    const upstream = await fetchImpl(href, { signal: controller.signal })
    const body = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      return { ok: false, configured: true, url: config.url, error: body.error || `OpenHands health returned ${upstream.status}` }
    }
    return {
      ok: true,
      configured: true,
      url: config.url,
      status: body.status || 'healthy',
    }
  } catch (error) {
    if (error?.name === 'AbortError') return { ok: false, configured: true, url: config.url, error: 'OpenHands timed out' }
    return { ok: false, configured: true, url: config.url, error: 'OpenHands is not running' }
  } finally {
    clearTimeout(timer)
  }
}

function conversationPayload(task, config) {
  return {
    agent: {
      kind: 'Agent',
      llm: {
        model: config.model,
        api_key: config.apiKey,
        temperature: 0,
        usage_id: 'pbmp-openhands',
      },
      tools: [
        { name: 'terminal' },
        { name: 'file_editor' },
        { name: 'task_tracker' },
      ],
      system_prompt_kwargs: { llm_security_analyzer: true },
    },
    workspace: {
      kind: 'LocalWorkspace',
      working_dir: config.workspace,
    },
    max_iterations: config.maxIterations,
    confirmation_policy: { kind: 'NeverConfirm' },
    stuck_detection: true,
    initial_message: {
      role: 'user',
      content: [{
        type: 'text',
        text: [
          task,
          '',
          'Work only inside the current sandbox workspace.',
          'Do not read host secrets, environment files, or credentials.',
          'Do not push git, open a browser, or change files outside this workspace.',
          'If tests fail, run them, explain the failure, and propose a fix.',
          'Return a short plain-text answer with the cause and the proposed fix.',
        ].join('\n'),
      }],
      run: true,
    },
  }
}

async function readJson(response) {
  const text = await response.text()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    return { text }
  }
}

function finalText(body) {
  if (!body || typeof body !== 'object') return String(body || '').trim()
  return String(body.response || body.text || body.message || '').trim()
}

async function waitForConversation(config, id, fetchImpl, deadline) {
  while (Date.now() < deadline) {
    const response = await fetchImpl(`${config.url}/api/conversations/${id}`, {
      headers: authHeaders(config),
    })
    const body = await readJson(response)
    if (!response.ok) {
      throw new Error(redact(body.detail || body.error || `OpenHands conversation returned ${response.status}`))
    }
    const status = String(body.execution_status || body.status || '').toLowerCase()
    if (['finished', 'error', 'stuck', 'paused'].includes(status)) return status
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  throw new Error('OpenHands took too long to finish.')
}

export async function runCodeTask(task, env = process.env, fetchImpl = fetch) {
  const text = String(task || '').trim()
  const blocked = rejectCodeTask(text)
  if (blocked) return { ok: false, error: blocked }
  const config = openhandsConfig(env)
  if (!config.configured) {
    return {
      ok: false,
      configured: false,
      error: 'OpenHands is not connected. Set OPENHANDS_URL to the Agent Server endpoint.',
    }
  }
  if (!config.apiKey) {
    return { ok: false, configured: true, error: 'OpenHands needs OPENAI_API_KEY in the workbench service.' }
  }
  const deadline = Date.now() + config.timeoutMs
  try {
    const created = await fetchImpl(`${config.url}/api/conversations`, {
      method: 'POST',
      headers: { ...authHeaders(config), 'Content-Type': 'application/json' },
      body: JSON.stringify(conversationPayload(text, config)),
    })
    const start = await readJson(created)
    if (!created.ok) {
      return {
        ok: false,
        configured: true,
        error: redact(start.detail || start.error || start.text || `OpenHands start returned ${created.status}`).slice(0, 500),
      }
    }
    const id = String(start.id || start.conversation_id || '').trim()
    if (!id) return { ok: false, configured: true, error: 'OpenHands did not return a conversation id.' }
    const status = await waitForConversation(config, id, fetchImpl, deadline)
    const finalResponse = await fetchImpl(`${config.url}/api/conversations/${id}/agent_final_response`, {
      headers: authHeaders(config),
    })
    const finalBody = await readJson(finalResponse)
    const report = finalText(finalBody)
    if (status !== 'finished' && !report) {
      return { ok: false, configured: true, conversationId: id, error: `OpenHands stopped with status ${status}.` }
    }
    return {
      ok: true,
      configured: true,
      conversationId: id,
      status,
      report: (report || `OpenHands finished with status ${status}.`).slice(0, 8000),
    }
  } catch (error) {
    const message = error?.name === 'AbortError' ? 'OpenHands timed out' : (error?.message || 'OpenHands is not running')
    return { ok: false, configured: true, error: redact(message) }
  }
}
