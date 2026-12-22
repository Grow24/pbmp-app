/** Store WhatsApp API configuration for one session or permanently. */

import { listApiProviders, parseLooseObject } from './whatsapp-api-call.js'

const SESSION_MS = 12 * 60 * 60 * 1000
const SECRET_KEY = /^(key|api_key|apikey|admin_key|token|secret|password|authorization)$/i

function cleanSender(sender) {
  return String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
}

function providerId(name) {
  return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function apiName(name) {
  return String(name || '').trim().toLowerCase().replace(/^\/+/, '').slice(0, 180)
}

function extractObject(text) {
  const start = String(text || '').indexOf('{')
  const end = String(text || '').lastIndexOf('}')
  if (start < 0 || end <= start) return null
  return String(text).slice(start, end + 1)
}

export function readWhatsAppApiConfigCommand(text, env = process.env) {
  const source = String(text || '').trim()
  if (!/^set\b/i.test(source)) return null
  const raw = extractObject(source)
  if (!raw) return { error: 'Configuration values must be key-value pairs in curly braces.' }
  let values
  try {
    values = parseLooseObject(raw)
  } catch {
    return { error: 'Configuration values must be key-value pairs in curly braces.' }
  }
  if (!values || typeof values !== 'object' || Array.isArray(values) || !Object.keys(values).length) {
    return { error: 'Configuration values must be key-value pairs in curly braces.' }
  }

  const all = source.match(/^set\s+all\s+(session|always)\s+\{/i)
  if (all) {
    return {
      scope: all[1].toLowerCase(),
      provider: '*',
      api: '*',
      values,
    }
  }

  const one = source.match(/^set\s+(session|always)\s+(\S+)\s+(.+?)\s+\{/i)
  if (!one) return { error: 'Use Set Session or Set Always, then the provider, API name, and values in curly braces.' }
  const providers = listApiProviders(env)
  const id = providerId(one[2])
  if (!providers[id]) return { error: `Unknown provider: ${one[2]}.` }
  const api = apiName(one[3])
  if (!api) return { error: 'Add the API name before the configuration values.' }
  return {
    scope: one[1].toLowerCase(),
    provider: id,
    api,
    values,
  }
}

export function redactWhatsAppApiConfigText(text) {
  const command = readWhatsAppApiConfigCommand(text)
  if (!command || command.error) return String(text || '')
  const hidden = Object.fromEntries(Object.keys(command.values).map((key) => [
    key,
    SECRET_KEY.test(key) ? '[hidden]' : command.values[key],
  ]))
  const head = String(text || '').slice(0, String(text || '').indexOf('{')).trim()
  return `${head} ${JSON.stringify(hidden)}`
}

export function formatWhatsAppApiConfigReply(command) {
  if (!command || command.error) return command?.error || 'The configuration could not be saved.'
  const where = command.provider === '*'
    ? 'all providers'
    : `${command.provider} ${command.api}`
  const keys = Object.keys(command.values)
  const secret = keys.filter((key) => SECRET_KEY.test(key))
  const lines = [
    `Saved ${command.scope === 'always' ? 'Always' : 'Session'} configuration for ${where}.`,
    `Keys: ${keys.join(', ')}.`,
  ]
  if (secret.length) lines.push('Secret values are stored and are not shown again.')
  if (command.scope === 'session') lines.push('Session configuration stays available for 12 hours.')
  else lines.push('Always configuration stays saved until you set it again.')
  return lines.join('\n')
}

export async function ensureWhatsAppApiConfigSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_api_config (
      sender VARCHAR(80) NOT NULL,
      scope VARCHAR(16) NOT NULL,
      provider VARCHAR(40) NOT NULL,
      api_name VARCHAR(180) NOT NULL,
      config_json MEDIUMTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (sender, scope, provider, api_name)
    )
  `)
}

export async function saveWhatsAppApiConfig(pool, sender, text, env = process.env) {
  const command = readWhatsAppApiConfigCommand(text, env)
  if (!command || command.error) return { ok: false, command, response: formatWhatsAppApiConfigReply(command) }
  const who = cleanSender(sender)
  if (!who) return { ok: false, command, response: 'The configuration could not be saved for this chat.' }
  await ensureWhatsAppApiConfigSchema(pool)
  const hiddenOnly = Object.entries(command.values).every(([key, value]) => !SECRET_KEY.test(key) || value === '[hidden]')
  if (hiddenOnly && Object.keys(command.values).some((key) => SECRET_KEY.test(key))) {
    return { ok: true, command, response: formatWhatsAppApiConfigReply(command) }
  }
  await pool.query(
    `INSERT INTO whatsapp_api_config (sender, scope, provider, api_name, config_json)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE config_json = VALUES(config_json), updated_at = CURRENT_TIMESTAMP`,
    [who, command.scope, command.provider, command.api, JSON.stringify(command.values)],
  )
  return { ok: true, command, response: formatWhatsAppApiConfigReply(command) }
}

function parseConfig(row) {
  try {
    const value = JSON.parse(row.config_json)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

function sessionFresh(row) {
  const updated = new Date(row.updated_at).getTime()
  return Number.isFinite(updated) && Date.now() - updated <= SESSION_MS
}

function apiMatches(savedApi, callApi) {
  const saved = apiName(savedApi)
  const call = apiName(callApi)
  if (!saved || saved === '*') return true
  if (saved === call) return true
  if (call.startsWith(`${saved}/`)) return true
  if (saved.endsWith('/admin')) {
    const family = saved.slice(0, -'/admin'.length)
    return call === family || call.startsWith(`${family}/`)
  }
  return false
}

export async function loadWhatsAppApiConfig(pool, sender, provider, api) {
  const who = cleanSender(sender)
  if (!who) return {}
  await ensureWhatsAppApiConfigSchema(pool)
  const [rows] = await pool.query(
    `SELECT scope, provider, api_name, config_json, updated_at
     FROM whatsapp_api_config
     WHERE sender = ?`,
    [who],
  )
  const merged = {}
  const order = [
    (row) => row.scope === 'always' && row.provider === '*',
    (row) => row.scope === 'session' && row.provider === '*',
    (row) => row.scope === 'always' && row.provider === provider && apiMatches(row.api_name, api),
    (row) => row.scope === 'session' && row.provider === provider && apiMatches(row.api_name, api),
  ]
  for (const match of order) {
    for (const row of rows) {
      if (!match(row)) continue
      if (row.scope === 'session' && !sessionFresh(row)) continue
      Object.assign(merged, parseConfig(row))
    }
  }
  return merged
}

export function splitStoredApiConfig(config) {
  const values = config && typeof config === 'object' ? config : {}
  const input = {}
  let key = ''
  for (const [name, value] of Object.entries(values)) {
    if (SECRET_KEY.test(name)) {
      if (!key && value != null && String(value).trim()) key = String(value).trim()
      continue
    }
    input[name] = value
  }
  return { key, input }
}

export function isSecretConfigKey(name) {
  return SECRET_KEY.test(String(name || ''))
}
