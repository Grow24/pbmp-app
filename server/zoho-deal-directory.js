/** Deal name to Zoho record ID directory. WhatsApp can say Analyze deal Benton. */

export const KNOWN_ZOHO_DEALS = [
  { recordId: '1499248000000550192', dealName: 'Benton' },
  { recordId: '1499248000000550193', dealName: 'Chanay' },
  { recordId: '1499248000000550194', dealName: 'Chemel' },
  { recordId: '1499248000000550195', dealName: 'Feltz Printing Service' },
  { recordId: '1499248000000550196', dealName: 'Printing Dimensions' },
  { recordId: '1499248000000550197', dealName: 'Chapman' },
  { recordId: '1499248000000550198', dealName: 'Morlong Associates' },
  { recordId: '1499248000000550199', dealName: 'Commercial Press' },
  { recordId: '1499248000000550200', dealName: 'Truhlar And Truhlar Attys' },
  { recordId: '1499248000000550201', dealName: 'King' },
]

const memoryDirectory = new Map()

export function dealNameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function rememberDeal(recordId, dealName) {
  const id = String(recordId || '').replace(/\D/g, '')
  const name = String(dealName || '').trim()
  const key = dealNameKey(name)
  if (!id || !key || /^not found$/i.test(name)) return null
  const row = { recordId: id, dealName: name, nameKey: key }
  memoryDirectory.set(key, row)
  return row
}

export function seedKnownDeals() {
  for (const deal of KNOWN_ZOHO_DEALS) rememberDeal(deal.recordId, deal.dealName)
  return KNOWN_ZOHO_DEALS.length
}

export function listRememberedDeals() {
  return [...memoryDirectory.values()]
}

export function findDealById(recordId) {
  const id = String(recordId || '').replace(/\D/g, '')
  return listRememberedDeals().find((row) => row.recordId === id) || null
}

export function findDealInMemory(subject) {
  const key = dealNameKey(subject)
  if (!key) return { match: null, matches: [] }
  const exact = memoryDirectory.get(key)
  if (exact) return { match: exact, matches: [exact] }
  const matches = listRememberedDeals().filter((row) => (
    row.nameKey.includes(key) || key.includes(row.nameKey)
  ))
  if (matches.length === 1) return { match: matches[0], matches }
  return { match: null, matches }
}

export function parseDealNameFromReply(reply, recordId = '') {
  const text = String(reply || '').replace(/\s+/g, ' ').trim()
  if (!text || /not[_ ]found/i.test(text)) return ''
  const named = text.match(/deal name[:\s*|-]+([A-Za-z0-9][A-Za-z0-9 .,&'-]{1,80})/i)
  if (named) return named[1].replace(/\*+/g, '').replace(/[\s|:*-]+$/g, '').trim()
  if (recordId && text.includes(recordId)) {
    const before = text.split(recordId)[0]
    const guess = before.match(/([A-Za-z][A-Za-z0-9 .,&'-]{1,80})\s*$/)
    if (guess) return guess[1].trim()
  }
  if (/^[A-Za-z0-9][A-Za-z0-9 .,&'-]{0,80}$/.test(text) && !/unable|error|sorry|need the deal/i.test(text)) {
    return text
  }
  return ''
}

export async function ensureDealDirectoryTable(pool) {
  if (!pool) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS zoho_deal_directory (
      record_id VARCHAR(32) PRIMARY KEY,
      deal_name VARCHAR(190) NOT NULL,
      name_key VARCHAR(190) NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_zoho_deal_name_key (name_key)
    )
  `)
}

export async function loadDealDirectory(pool) {
  seedKnownDeals()
  if (!pool) return listRememberedDeals()
  await ensureDealDirectoryTable(pool)
  const [rows] = await pool.query('SELECT record_id, deal_name FROM zoho_deal_directory')
  for (const row of rows || []) rememberDeal(row.record_id, row.deal_name)
  for (const deal of listRememberedDeals()) {
    await saveDealDirectoryRow(pool, deal.recordId, deal.dealName)
  }
  return listRememberedDeals()
}

export async function saveDealDirectoryRow(pool, recordId, dealName) {
  const row = rememberDeal(recordId, dealName)
  if (!row || !pool) return row
  await ensureDealDirectoryTable(pool)
  await pool.query(
    `INSERT INTO zoho_deal_directory (record_id, deal_name, name_key)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE deal_name = VALUES(deal_name), name_key = VALUES(name_key)`,
    [row.recordId, row.dealName, row.nameKey],
  )
  return row
}

export function dealScanRange(env = process.env) {
  const start = String(env.ZOHO_DEAL_SCAN_START || '1499248000000550190').replace(/\D/g, '')
  const end = String(env.ZOHO_DEAL_SCAN_END || '1499248000000550250').replace(/\D/g, '')
  return { start, end }
}

export function dealIdsInRange(start, end) {
  const from = BigInt(start)
  const to = BigInt(end)
  if (to < from || to - from > 200n) return []
  const ids = []
  for (let id = from; id <= to; id += 1n) ids.push(String(id))
  return ids
}

seedKnownDeals()
