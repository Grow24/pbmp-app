/** WhatsApp pipe to the common ChatGPT account. The API key stays on the server. */

const DEFAULT_ACCOUNT = 'grow24.ai.collaboration@gmail.com'

export function commonOpenAiAccount(env = process.env) {
  return String(env.OPENAI_COMMON_ACCOUNT || DEFAULT_ACCOUNT).trim().toLowerCase()
}

function cleanPhrase(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

export function readOpenAiConnect(text, env = process.env) {
  const value = cleanPhrase(text)
  const match = value.match(/^connect to openai(?:\s*\(\s*([^)]+?)\s*\)|\s+(\S+@\S+))$/i)
  if (!match) return null
  const email = String(match[1] || match[2] || '').trim().toLowerCase()
  const account = commonOpenAiAccount(env)
  return {
    email,
    account,
    matched: Boolean(email) && email === account,
  }
}

export function wantsOpenAiDisconnect(text) {
  return /^disconnect from openai$/i.test(cleanPhrase(text))
}

export async function openOpenAiPipe(pool, sender, account) {
  await pool.query(
    `INSERT INTO whatsapp_openai_pipes (sender, account)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE account = VALUES(account), connected_at = CURRENT_TIMESTAMP`,
    [sender, account],
  )
}

export async function closeOpenAiPipe(pool, sender) {
  const [result] = await pool.query('DELETE FROM whatsapp_openai_pipes WHERE sender = ?', [sender])
  return Number(result.affectedRows || 0) > 0
}

export async function openAiPipeAccount(pool, sender) {
  const [rows] = await pool.query(
    'SELECT account FROM whatsapp_openai_pipes WHERE sender = ? LIMIT 1',
    [sender],
  )
  return rows[0]?.account || ''
}
