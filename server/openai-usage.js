/** Token usage and remaining balance. Figures come from recorded calls or OpenAI. Never invented. */

const PUBLIC_HOST = 'https://www.pbmp.grow24.ai'

export function usagePageUrl() {
  return `${PUBLIC_HOST}/usage`
}

function clean(text) {
  return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function wantsUsageReport(text) {
  return [
    'token usage',
    'openai usage',
    'usage',
    'remaining balance',
    'openai balance',
    'token balance',
    'balance',
    'usage and balance',
  ].includes(clean(text))
}

function envFirst(env, ...keys) {
  for (const key of keys) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

function tokenCount(value) {
  const count = Number(value)
  return Number.isFinite(count) && count > 0 ? Math.round(count) : 0
}

export async function recordUsage(pool, source, model, usage) {
  if (!usage || typeof usage !== 'object') return false
  const prompt = tokenCount(usage.prompt_tokens ?? usage.input_tokens)
  const completion = tokenCount(usage.completion_tokens ?? usage.output_tokens)
  const total = tokenCount(usage.total_tokens) || prompt + completion
  if (!prompt && !completion && !total) return false
  await pool.query(
    `INSERT INTO openai_usage_events (source, model, prompt_tokens, completion_tokens, total_tokens)
     VALUES (?, ?, ?, ?, ?)`,
    [String(source || 'chat').slice(0, 40), String(model || '').slice(0, 80), prompt, completion, total],
  )
  return true
}

async function sumRecorded(pool, sinceSql) {
  const [rows] = await pool.query(
    `SELECT
       COUNT(*) AS requests,
       COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
       COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
       COALESCE(SUM(total_tokens), 0) AS total_tokens
     FROM openai_usage_events
     WHERE created_at >= ${sinceSql}`,
  )
  const row = rows[0] || {}
  return {
    requests: Number(row.requests || 0),
    promptTokens: Number(row.prompt_tokens || 0),
    completionTokens: Number(row.completion_tokens || 0),
    totalTokens: Number(row.total_tokens || 0),
  }
}

async function readJson(url, key) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(20000),
  })
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { ok: response.ok, status: response.status, json }
}

async function readPages(url, key) {
  const pages = []
  let next = url
  for (let i = 0; i < 8 && next; i += 1) {
    const page = await readJson(next, key)
    if (!page.ok) return { ok: false, status: page.status, pages: [] }
    pages.push(page.json || {})
    const cursor = page.json?.next_page
    if (!page.json?.has_more || !cursor) break
    const joined = new URL(url)
    joined.searchParams.set('page', cursor)
    next = joined.toString()
  }
  return { ok: true, status: 200, pages }
}

function sumUsagePages(pages) {
  const total = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 }
  for (const page of pages) {
    for (const bucket of page.data || []) {
      for (const row of bucket.results || []) {
        total.requests += tokenCount(row.num_model_requests)
        total.promptTokens += tokenCount(row.input_tokens)
        total.completionTokens += tokenCount(row.output_tokens)
        total.totalTokens += tokenCount(row.input_tokens) + tokenCount(row.output_tokens)
      }
    }
  }
  return total
}

function sumCostPages(pages) {
  let amount = 0
  let currency = ''
  let seen = false
  for (const page of pages) {
    for (const bucket of page.data || []) {
      for (const row of bucket.results || []) {
        const value = Number(row?.amount?.value)
        if (!Number.isFinite(value)) continue
        amount += value
        seen = true
        if (!currency && row?.amount?.currency) currency = String(row.amount.currency)
      }
    }
  }
  return seen ? { amount, currency: currency || 'usd' } : null
}

function readCreditBalance(json) {
  if (!json || typeof json !== 'object') return null
  const available = Number(json.total_available)
  const granted = Number(json.total_granted)
  const used = Number(json.total_used)
  if (![available, granted, used].some((value) => Number.isFinite(value))) return null
  return {
    available: Number.isFinite(available) ? available : null,
    granted: Number.isFinite(granted) ? granted : null,
    used: Number.isFinite(used) ? used : null,
  }
}

async function readOrganization(key, startTime, endTime) {
  const usageUrl = `https://api.openai.com/v1/organization/usage/completions?start_time=${startTime}&end_time=${endTime}&bucket_width=1d&limit=31`
  const costUrl = `https://api.openai.com/v1/organization/costs?start_time=${startTime}&end_time=${endTime}&limit=31`
  const usage = await readPages(usageUrl, key)
  const costs = usage.ok ? await readPages(costUrl, key) : { ok: false, status: usage.status, pages: [] }
  if (!usage.ok) {
    return { ok: false, status: usage.status, usage: null, cost: null }
  }
  return {
    ok: true,
    status: 200,
    usage: sumUsagePages(usage.pages),
    cost: costs.ok ? sumCostPages(costs.pages) : null,
    costStatus: costs.status,
  }
}

export async function buildUsageSnapshot(pool, env = process.env, chatKeyOverride = '') {
  const recordedToday = await sumRecorded(pool, 'UTC_DATE()')
  const recordedWeek = await sumRecorded(pool, 'UTC_TIMESTAMP() - INTERVAL 7 DAY')
  const chatKey = envFirst(env, 'AI_API_KEY', 'OPENAI_API_KEY', 'LIBRECHAT_API_KEY') || String(chatKeyOverride || '').trim()
  const adminKey = envFirst(env, 'OPENAI_ADMIN_KEY', 'OPENAI_ADMIN_API_KEY')
  const now = Math.floor(Date.now() / 1000)
  const weekStart = now - 7 * 24 * 60 * 60
  const dayStart = Math.floor(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) / 1000)

  let organization = { configured: Boolean(adminKey), ok: false, status: 0, today: null, week: null, costWeek: null }
  const orgKey = adminKey || chatKey
  if (orgKey) {
    try {
      const week = await readOrganization(orgKey, weekStart, now + 1)
      const today = week.ok ? await readOrganization(orgKey, dayStart, now + 1) : week
      organization = {
        configured: Boolean(adminKey),
        triedChatKey: !adminKey,
        ok: Boolean(week.ok),
        status: week.status,
        today: today.ok ? today.usage : null,
        week: week.ok ? week.usage : null,
        costWeek: week.ok ? week.cost : null,
      }
    } catch {
      organization = { ...organization, triedChatKey: !adminKey, ok: false, status: 0 }
    }
  }

  let balance = { ok: false, status: 0, available: null, granted: null, used: null }
  const balanceKey = adminKey || chatKey
  if (balanceKey) {
    try {
      const grants = await readJson('https://api.openai.com/v1/dashboard/billing/credit_grants', balanceKey)
      const parsed = grants.ok ? readCreditBalance(grants.json) : null
      balance = {
        ok: Boolean(parsed),
        status: grants.status,
        available: parsed?.available ?? null,
        granted: parsed?.granted ?? null,
        used: parsed?.used ?? null,
      }
    } catch {
      balance = { ok: false, status: 0, available: null, granted: null, used: null }
    }
  }

  return {
    recordedToday,
    recordedWeek,
    organization,
    balance,
    pageUrl: usagePageUrl(),
    checkedAt: new Date().toISOString(),
  }
}

function lineFor(label, totals) {
  return `${label}: ${totals.requests} requests, ${totals.promptTokens} input tokens, ${totals.completionTokens} output tokens, ${totals.totalTokens} total tokens.`
}

export function formatUsageReply(snapshot) {
  const lines = [
    'PBMP token usage, counted in UTC.',
    lineFor('PBMP recorded today', snapshot.recordedToday),
    lineFor('PBMP recorded in the last 7 days', snapshot.recordedWeek),
    'These PBMP counts start from calls this server recorded. Earlier calls are not in this PBMP total.',
  ]
  if (snapshot.organization?.ok && snapshot.organization.week) {
    if (snapshot.organization.today) lines.push(lineFor('OpenAI organization today', snapshot.organization.today))
    lines.push(lineFor('OpenAI organization in the last 7 days', snapshot.organization.week))
    if (snapshot.organization.costWeek) {
      const cost = snapshot.organization.costWeek
      lines.push(`OpenAI organization cost in the last 7 days: ${cost.amount} ${cost.currency}.`)
    } else {
      lines.push('OpenAI organization cost was not returned for the last 7 days.')
    }
  } else if (snapshot.organization?.configured) {
    lines.push('OpenAI organization usage was not returned for the configured admin key.')
  } else {
    lines.push('OpenAI organization usage was not read. The chat key did not return organization usage, and an admin usage key is not set on this server.')
  }
  if (snapshot.balance?.ok && snapshot.balance.available != null) {
    lines.push(`Remaining balance returned by OpenAI: ${snapshot.balance.available}.`)
    if (snapshot.balance.granted != null) lines.push(`Credit granted: ${snapshot.balance.granted}.`)
    if (snapshot.balance.used != null) lines.push(`Credit used: ${snapshot.balance.used}.`)
  } else {
    lines.push('Remaining balance was not returned by OpenAI. The usage report can show tokens and cost. It does not include a remaining prepaid balance unless OpenAI returns that figure.')
  }
  lines.push(`Usage page: ${snapshot.pageUrl}`)
  return lines.join('\n')
}
