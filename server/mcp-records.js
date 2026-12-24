import { pool } from './db.js'
import { searchKnowledgeRag } from './knowledge-rag.js'
import { ensurePatternRecords } from './pattern-agents.js'

function dateText(value) {
  if (!value) return ''
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${value.getFullYear()}-${month}-${day}`
  }
  return String(value).slice(0, 10)
}

function money(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

export function projectJson(row) {
  const budget = money(row.budget_amount)
  const actual = money(row.actual_cost)
  return {
    project_id: row.slug,
    name: row.name,
    status: row.status,
    owner: row.owner,
    summary: row.summary,
    budget,
    actual_cost: actual,
    currency: row.currency,
    budget_consumed_pct: budget > 0 ? Math.round((actual / budget) * 1000) / 10 : null,
    schedule_variance_pct: money(row.schedule_variance_pct),
    funding_recommendation: row.funding_recommendation,
    data_as_of: dateText(row.data_as_of),
  }
}

export async function ensureBusinessRecords() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_projects (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'active',
      owner VARCHAR(120) NOT NULL DEFAULT '',
      summary TEXT NULL,
      budget_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      actual_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR',
      schedule_variance_pct DECIMAL(6,2) NOT NULL DEFAULT 0,
      funding_recommendation VARCHAR(180) NOT NULL DEFAULT '',
      data_as_of DATE NULL
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_risks (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_slug VARCHAR(64) NOT NULL,
      title VARCHAR(180) NOT NULL,
      severity VARCHAR(16) NOT NULL DEFAULT 'medium',
      owner VARCHAR(120) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'open',
      note TEXT NULL,
      INDEX idx_pbmp_risks_project (project_slug)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_benefits (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_slug VARCHAR(64) NOT NULL,
      title VARCHAR(180) NOT NULL,
      amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR',
      note TEXT NULL,
      INDEX idx_pbmp_benefits_project (project_slug)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_sales (
      id INT AUTO_INCREMENT PRIMARY KEY,
      product_id VARCHAR(64) NOT NULL,
      geography VARCHAR(16) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR',
      revenue DECIMAL(14,2) NOT NULL DEFAULT 0,
      target_revenue DECIMAL(14,2) NOT NULL DEFAULT 0,
      units INT NOT NULL DEFAULT 0,
      gross_margin DECIMAL(14,2) NOT NULL DEFAULT 0,
      customer_count INT NOT NULL DEFAULT 0,
      data_as_of DATE NULL,
      INDEX idx_pbmp_sales_lookup (product_id, geography, kind)
    )
  `)
  await ensureSalesTargetColumn()
  await ensureKnowledgeRecords()
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_requirements (
      id INT AUTO_INCREMENT PRIMARY KEY,
      project_slug VARCHAR(64) NOT NULL,
      title VARCHAR(180) NOT NULL,
      body TEXT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'draft',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pbmp_requirements_project (project_slug)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_tool_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tool_name VARCHAR(64) NOT NULL,
      args_json JSON NULL,
      result_text TEXT NULL,
      is_error TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)

  const [existing] = await pool.query('SELECT slug FROM pbmp_projects WHERE slug = ? LIMIT 1', ['alpha'])
  if (!existing.length) {
    await pool.query(
      `INSERT INTO pbmp_projects
        (slug, name, status, owner, summary, budget_amount, actual_cost, currency, schedule_variance_pct, funding_recommendation, data_as_of)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'alpha',
        'Project Alpha',
        'active',
        'Steering committee',
        'Customer portal rebuild. The vendor milestone for the identity service is late.',
        10000000,
        7240000,
        'INR',
        -18,
        'Continue, if the vendor-delay risk has an owner and a date.',
        '2026-10-26',
      ],
    )
    await pool.query(
      `INSERT INTO pbmp_risks (project_slug, title, severity, owner, status, note) VALUES
        ('alpha', 'Vendor delay', 'high', 'Vendor manager', 'open', 'Identity-service milestone is late.'),
        ('alpha', 'Scope creep', 'medium', 'Product owner', 'open', 'Portal requests are still being added.'),
        ('alpha', 'Steering pack not approved', 'medium', 'PMO', 'open', 'The latest pack is waiting on the committee.')`,
    )
    await pool.query(
      `INSERT INTO pbmp_benefits (project_slug, title, amount, currency, note) VALUES
        ('alpha', 'Expected benefit', 18.4, 'INR_CR', 'Benefit case stored with the project. This is not a live finance-system feed.')`,
    )
    await pool.query(
      `INSERT INTO pbmp_sales
        (product_id, geography, kind, period_start, period_end, currency, revenue, target_revenue, units, gross_margin, customer_count, data_as_of)
       VALUES
        ('PBMP-CORE', 'IN', 'actual', '2026-01-01', '2026-03-31', 'INR', 4200000, 5000000, 180, 1260000, 42, '2026-04-02'),
        ('PBMP-CORE', 'IN', 'forecast', '2026-04-01', '2026-06-30', 'INR', 4600000, 5000000, 200, 1400000, 48, '2026-04-02')`,
    )
  }
  await ensureSocietyRecords()
  await ensurePatternRecords()
}

async function ensureSalesTargetColumn() {
  const [columns] = await pool.query(
    `SELECT COLUMN_NAME AS name
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pbmp_sales' AND COLUMN_NAME = 'target_revenue'`,
  )
  if (!columns.length) {
    await pool.query('ALTER TABLE pbmp_sales ADD COLUMN target_revenue DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER revenue')
  }
  await pool.query(
    `UPDATE pbmp_sales
     SET target_revenue = 5000000
     WHERE product_id = 'PBMP-CORE' AND geography = 'IN' AND target_revenue = 0`,
  )
}

export function salesComparison(row) {
  const revenue = money(row.revenue)
  const target = money(row.target_revenue)
  const variance = Math.round((revenue - target) * 100) / 100
  return {
    revenue,
    target,
    variance,
    shortfall: variance < 0 ? Math.abs(variance) : 0,
    achievement_pct: target > 0 ? Math.round((revenue / target) * 1000) / 10 : null,
  }
}

function societyId(value) {
  return String(value || '').trim().slice(0, 64)
}

export async function ensureSocietyRecords() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_bye_laws (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      rule_id VARCHAR(32) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      title VARCHAR(180) NOT NULL,
      body TEXT NOT NULL,
      data_as_of DATE NULL,
      UNIQUE KEY uq_pbmp_bye (society_id, rule_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_tickets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      ticket_id VARCHAR(32) NOT NULL,
      title VARCHAR(180) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'open',
      location VARCHAR(120) NOT NULL DEFAULT '',
      opened_by VARCHAR(80) NOT NULL DEFAULT '',
      UNIQUE KEY uq_pbmp_ticket (society_id, ticket_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_dues (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      unit_id VARCHAR(32) NOT NULL,
      period VARCHAR(16) NOT NULL,
      amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR',
      status VARCHAR(32) NOT NULL DEFAULT 'open',
      penalty_rate DECIMAL(8,4) NOT NULL DEFAULT 0,
      data_as_of DATE NULL,
      note VARCHAR(240) NOT NULL DEFAULT '',
      INDEX idx_pbmp_dues_society (society_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      unit_id VARCHAR(32) NOT NULL,
      amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR',
      paid_on DATE NULL,
      note VARCHAR(240) NOT NULL DEFAULT '',
      INDEX idx_pbmp_payments_society (society_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_governance_rules (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      rule_id VARCHAR(32) NOT NULL,
      title VARCHAR(180) NOT NULL,
      body TEXT NOT NULL,
      data_as_of DATE NULL,
      UNIQUE KEY uq_pbmp_governance (society_id, rule_id)
    )
  `)
  const [bye] = await pool.query(
    'SELECT rule_id FROM pbmp_bye_laws WHERE society_id = ? AND rule_id = ? LIMIT 1',
    ['local', 'BL-1'],
  )
  if (bye.length) {
    await ensureStoredPlaces()
    await ensureStoredImages()
    return
  }
  await pool.query(
    `INSERT INTO pbmp_bye_laws (society_id, rule_id, kind, title, body, data_as_of) VALUES
      ('local', 'BL-1', 'rights', 'Inspect the minute book', 'A member may inspect the stored minute book. This is a stored demo rule, not a filed statute.', '2026-10-26'),
      ('local', 'BL-2', 'obligations', 'Keep the maintenance account current', 'A member keeps the stored maintenance account current. This is a stored demo rule, not a filed statute.', '2026-10-26')`,
  )
  await pool.query(
    `INSERT INTO pbmp_tickets (society_id, ticket_id, title, status, location, opened_by) VALUES
      ('local', 'T-1001', 'Lift lobby light', 'open', 'A wing', 'desk')`,
  )
  await pool.query(
    `INSERT INTO pbmp_dues
      (society_id, unit_id, period, amount, currency, status, penalty_rate, data_as_of, note)
     VALUES
      ('local', 'A-101', '2026-10', 2500, 'INR', 'overdue', 0.0200, '2026-10-26', 'Stored demo dues. This is not a live ledger.')`,
  )
  await pool.query(
    `INSERT INTO pbmp_payments (society_id, unit_id, amount, currency, paid_on, note) VALUES
      ('local', 'A-101', 2500, 'INR', '2026-09-05', 'Stored demo payment. This is not a live ledger.')`,
  )
  await pool.query(
    `INSERT INTO pbmp_governance_rules (society_id, rule_id, title, body, data_as_of) VALUES
      ('local', 'GR-1', 'Quorum', 'Stored demo rule: the general body quorum written in this row is 11. This is not a live resolution.', '2026-10-26')`,
  )
  await ensureStoredPlaces()
  await ensureStoredImages()
}

async function ensureStoredPlaces() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_places (
      id INT AUTO_INCREMENT PRIMARY KEY,
      society_id VARCHAR(64) NOT NULL,
      place_id VARCHAR(64) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      name VARCHAR(160) NOT NULL,
      address VARCHAR(240) NOT NULL DEFAULT '',
      latitude DECIMAL(10,7) NULL,
      longitude DECIMAL(10,7) NULL,
      UNIQUE KEY uq_pbmp_place (society_id, place_id)
    )
  `)
  const [office] = await pool.query(
    'SELECT place_id FROM pbmp_places WHERE society_id = ? AND place_id = ? LIMIT 1',
    ['local', 'office'],
  )
  const officeAddress = '321, EFC Business Center, 3rd Floor, A-Block, KPCT Mall, Fatimanagar, Pune 411013'
  const officeLatitude = 18.506731948226292
  const officeLongitude = 73.90316305884743
  if (!office.length) {
    await pool.query(
      `INSERT INTO pbmp_places (society_id, place_id, kind, name, address, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['local', 'office', 'office', 'Society office', officeAddress, officeLatitude, officeLongitude],
    )
  } else {
    await pool.query(
      `UPDATE pbmp_places
       SET address = ?, latitude = ?, longitude = ?
       WHERE society_id = ? AND place_id = ? AND latitude IS NULL AND longitude IS NULL`,
      [officeAddress, officeLatitude, officeLongitude, 'local', 'office'],
    )
  }
  const [ticket] = await pool.query(
    'SELECT place_id FROM pbmp_places WHERE society_id = ? AND place_id = ? LIMIT 1',
    ['local', 'T-1001'],
  )
  if (!ticket.length) {
    await pool.query(
      `INSERT INTO pbmp_places (society_id, place_id, kind, name, address, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, NULL, NULL)`,
      ['local', 'T-1001', 'ticket', 'Lift lobby light', 'A wing'],
    )
  }
}

async function ensureStoredImages() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_stored_images (
      id INT AUTO_INCREMENT PRIMARY KEY,
      kind VARCHAR(32) NOT NULL,
      ref_id VARCHAR(64) NOT NULL,
      file_name VARCHAR(180) NOT NULL,
      caption VARCHAR(240) NOT NULL DEFAULT '',
      UNIQUE KEY uq_pbmp_image (kind, ref_id)
    )
  `)
}

export async function readPlace(society, placeId) {
  const id = societyId(society)
  const selected = String(placeId || '').trim()
  if (!id || !selected) return null
  const [rows] = await pool.query(
    'SELECT place_id, kind, name, address, latitude, longitude FROM pbmp_places WHERE society_id = ? AND place_id = ? LIMIT 1',
    [id, selected],
  )
  return rows[0] || null
}

export async function listPlaces(society, kind) {
  const id = societyId(society)
  const selected = String(kind || '').trim()
  const params = [id]
  let sql = 'SELECT place_id, kind, name, address, latitude, longitude FROM pbmp_places WHERE society_id = ?'
  if (selected) {
    sql += ' AND kind = ?'
    params.push(selected)
  }
  sql += ' ORDER BY place_id'
  const [rows] = await pool.query(sql, params)
  return rows
}

export async function readStoredImage(kind, refId) {
  const imageKind = String(kind || '').trim()
  const selected = String(refId || '').trim()
  if (!imageKind || !selected) return null
  const [rows] = await pool.query(
    'SELECT kind, ref_id, file_name, caption FROM pbmp_stored_images WHERE kind = ? AND ref_id = ? LIMIT 1',
    [imageKind, selected],
  )
  return rows[0] || null
}

export async function searchStoredProducts(query) {
  const selected = String(query || '').trim()
  const [rows] = await pool.query(
    `SELECT DISTINCT product_id FROM pbmp_sales
     WHERE ? = '' OR product_id LIKE ?
     ORDER BY product_id`,
    [selected, `%${selected}%`],
  )
  return rows.map((row) => String(row.product_id || '').trim()).filter(Boolean)
}

export async function getStoredProduct(productId) {
  const selected = String(productId || '').trim()
  if (!selected) return null
  const [rows] = await pool.query(
    `SELECT product_id, geography, kind, period_start, period_end, currency, revenue, units, gross_margin, customer_count, data_as_of
     FROM pbmp_sales WHERE product_id = ? ORDER BY kind, period_start`,
    [selected],
  )
  if (!rows.length) return null
  return {
    product_id: selected,
    source: 'stored',
    note: 'Stored demo sales. This is not a live finance feed.',
    rows: rows.map((row) => ({
      product_id: row.product_id,
      geography: row.geography,
      kind: row.kind,
      period_start: dateText(row.period_start),
      period_end: dateText(row.period_end),
      currency: row.currency,
      revenue: money(row.revenue),
      units: Number(row.units),
      gross_margin: money(row.gross_margin),
      customer_count: Number(row.customer_count),
      data_as_of: dateText(row.data_as_of),
    })),
  }
}

export async function listByeLaws(society, kind) {
  const id = societyId(society)
  const selected = String(kind || '').trim()
  const params = [id]
  let sql = 'SELECT rule_id, kind, title, body, data_as_of FROM pbmp_bye_laws WHERE society_id = ?'
  if (selected) {
    sql += ' AND kind = ?'
    params.push(selected)
  }
  sql += ' ORDER BY rule_id'
  const [rows] = await pool.query(sql, params)
  return { society_id: id, source: 'stored', rules: rows }
}

export async function validateStoredRule(society, ruleId) {
  const id = societyId(society)
  const rule = String(ruleId || '').trim()
  const [rows] = await pool.query(
    'SELECT rule_id, kind, title, body, data_as_of FROM pbmp_bye_laws WHERE society_id = ? AND rule_id = ? LIMIT 1',
    [id, rule],
  )
  if (!rows.length) return { society_id: id, rule_id: rule, found: false, source: 'stored' }
  return { society_id: id, found: true, source: 'stored', rule: rows[0] }
}

export async function createTicket(society, title, openedBy) {
  const id = societyId(society)
  const text = String(title || '').trim().slice(0, 180)
  if (!id || !text) return null
  const [result] = await pool.query(
    'INSERT INTO pbmp_tickets (society_id, ticket_id, title, status, opened_by) VALUES (?, ?, ?, ?, ?)',
    [id, `new-${Date.now()}`, text, 'open', String(openedBy || '').slice(0, 80)],
  )
  const ticketId = `T-${1000 + Number(result.insertId)}`
  await pool.query('UPDATE pbmp_tickets SET ticket_id = ? WHERE id = ?', [ticketId, result.insertId])
  return { society_id: id, ticket_id: ticketId, title: text, status: 'open', source: 'stored' }
}

export function normalizeTicketId(value) {
  const raw = String(value || '').trim().toUpperCase()
  const match = raw.match(/\bT[\s_-]*(\d{1,8})\b/)
  if (!match) return ''
  return `T-${match[1]}`
}

async function readTicket(society, ticketId) {
  const id = societyId(society)
  const selected = normalizeTicketId(ticketId)
  if (!id || !selected) return { society_id: id, ticket_id: selected, row: null }
  const [rows] = await pool.query(
    'SELECT ticket_id, title, status, location, opened_by FROM pbmp_tickets WHERE society_id = ? AND ticket_id = ? LIMIT 1',
    [id, selected],
  )
  return { society_id: id, ticket_id: selected, row: rows[0] || null }
}

function ticketResult(found, extra = {}) {
  if (!found.row) {
    return {
      society_id: found.society_id,
      ticket_id: found.ticket_id,
      found: false,
      changed: false,
      source: 'stored',
      tickets: [],
      ...extra,
    }
  }
  return {
    society_id: found.society_id,
    ticket_id: found.row.ticket_id,
    found: true,
    source: 'stored',
    tickets: [found.row],
    ...extra,
  }
}

export async function listTickets(society, ticketId) {
  const id = societyId(society)
  const selected = String(ticketId || '').trim()
  const params = [id]
  let sql = 'SELECT ticket_id, title, status, location, opened_by FROM pbmp_tickets WHERE society_id = ?'
  if (selected) {
    const normalized = normalizeTicketId(selected)
    if (!normalized) return { society_id: id, source: 'stored', tickets: [] }
    sql += ' AND ticket_id = ?'
    params.push(normalized)
  }
  sql += ' ORDER BY id'
  const [rows] = await pool.query(sql, params)
  return { society_id: id, source: 'stored', tickets: rows }
}

export async function modifyTicket(society, ticketId, title) {
  const found = await readTicket(society, ticketId)
  const text = String(title || '').trim().slice(0, 180)
  if (!found.ticket_id) return ticketResult(found, { error: 'A ticket id is required.' })
  if (!text) return ticketResult(found, { changed: false, error: 'A new ticket title is required.' })
  if (!found.row) return ticketResult(found)
  if (found.row.status === 'cancelled') {
    return ticketResult(found, { changed: false, error: 'A cancelled ticket cannot be modified.' })
  }
  await pool.query(
    'UPDATE pbmp_tickets SET title = ? WHERE society_id = ? AND ticket_id = ?',
    [text, found.society_id, found.ticket_id],
  )
  const updated = await readTicket(found.society_id, found.ticket_id)
  return ticketResult(updated, { changed: true })
}

export async function cancelTicket(society, ticketId) {
  const found = await readTicket(society, ticketId)
  if (!found.ticket_id) return ticketResult(found, { error: 'A ticket id is required.' })
  if (!found.row) return ticketResult(found)
  if (found.row.status === 'cancelled') {
    return ticketResult(found, { changed: false, error: 'This ticket is already cancelled.' })
  }
  await pool.query(
    "UPDATE pbmp_tickets SET status = 'cancelled' WHERE society_id = ? AND ticket_id = ?",
    [found.society_id, found.ticket_id],
  )
  const updated = await readTicket(found.society_id, found.ticket_id)
  return ticketResult(updated, { changed: true })
}

export async function escalateTicket(society, ticketId) {
  const found = await readTicket(society, ticketId)
  if (!found.ticket_id) return ticketResult(found, { error: 'A ticket id is required.' })
  if (!found.row) return ticketResult(found)
  if (found.row.status === 'cancelled') {
    return ticketResult(found, { changed: false, error: 'A cancelled ticket cannot be escalated.' })
  }
  if (found.row.status === 'escalated') {
    return ticketResult(found, { changed: false, error: 'This ticket is already escalated.' })
  }
  await pool.query(
    "UPDATE pbmp_tickets SET status = 'escalated' WHERE society_id = ? AND ticket_id = ?",
    [found.society_id, found.ticket_id],
  )
  const updated = await readTicket(found.society_id, found.ticket_id)
  return ticketResult(updated, { changed: true })
}

export async function listDues(society, unitId) {
  const id = societyId(society)
  const unit = String(unitId || '').trim()
  const params = [id]
  let sql = 'SELECT unit_id, period, amount, currency, status, penalty_rate, data_as_of, note FROM pbmp_dues WHERE society_id = ?'
  if (unit) {
    sql += ' AND unit_id = ?'
    params.push(unit)
  }
  sql += ' ORDER BY period, unit_id'
  const [rows] = await pool.query(sql, params)
  return rows.map((row) => ({ ...row, amount: money(row.amount), penalty_rate: money(row.penalty_rate) }))
}

export async function listPayments(society, unitId) {
  const id = societyId(society)
  const unit = String(unitId || '').trim()
  const params = [id]
  let sql = 'SELECT unit_id, amount, currency, paid_on, note FROM pbmp_payments WHERE society_id = ?'
  if (unit) {
    sql += ' AND unit_id = ?'
    params.push(unit)
  }
  sql += ' ORDER BY paid_on, id'
  const [rows] = await pool.query(sql, params)
  return {
    society_id: id,
    source: 'stored',
    payments: rows.map((row) => ({ ...row, amount: money(row.amount), paid_on: dateText(row.paid_on) })),
  }
}

export async function calculateStoredPenalty(society, unitId) {
  const rows = await listDues(society, unitId)
  return {
    society_id: societyId(society),
    source: 'stored',
    note: 'Penalty is the stored amount times the stored penalty_rate on overdue rows. This is not a live ledger.',
    rows: rows.map((row) => ({
      ...row,
      penalty: row.status === 'overdue' ? Math.round(row.amount * row.penalty_rate * 100) / 100 : 0,
    })),
  }
}

export async function listGovernanceRules(society, topic) {
  const id = societyId(society)
  const selected = String(topic || '').trim()
  const params = [id]
  let sql = 'SELECT rule_id, title, body, data_as_of FROM pbmp_governance_rules WHERE society_id = ?'
  if (selected) {
    sql += ' AND (rule_id = ? OR title LIKE ?)'
    params.push(selected, `%${selected}%`)
  }
  sql += ' ORDER BY rule_id'
  const [rows] = await pool.query(sql, params)
  return { society_id: id, source: 'stored', rules: rows }
}

export async function listProjects(limit, offset) {
  const size = Math.min(Math.max(Number(limit) || 5, 1), 20)
  const start = Math.max(Number(offset) || 0, 0)
  const [rows] = await pool.query(
    'SELECT * FROM pbmp_projects ORDER BY id LIMIT ? OFFSET ?',
    [size, start],
  )
  const [count] = await pool.query('SELECT COUNT(*) AS total FROM pbmp_projects')
  return { projects: rows.map(projectJson), limit: size, offset: start, total: Number(count[0].total) }
}

export async function getProject(projectId) {
  const [rows] = await pool.query('SELECT * FROM pbmp_projects WHERE slug = ? LIMIT 1', [String(projectId || '').trim()])
  return rows[0] || null
}

export async function listRisks(projectId, limit) {
  const size = Math.min(Math.max(Number(limit) || 5, 1), 20)
  const [rows] = await pool.query(
    `SELECT id, title, severity, owner, status, note
     FROM pbmp_risks WHERE project_slug = ? ORDER BY FIELD(severity, 'critical', 'high', 'medium', 'low'), id LIMIT ?`,
    [projectId, size],
  )
  return rows
}

export async function listBenefits(projectId) {
  const [rows] = await pool.query(
    'SELECT id, title, amount, currency, note FROM pbmp_benefits WHERE project_slug = ? ORDER BY id',
    [projectId],
  )
  return rows.map((row) => ({ ...row, amount: money(row.amount) }))
}

export async function listSales({ productId, geography, startDate, endDate, kind }) {
  const [rows] = await pool.query(
    `SELECT product_id, geography, kind, period_start, period_end, currency, revenue, target_revenue, units, gross_margin, customer_count, data_as_of
     FROM pbmp_sales
     WHERE product_id = ? AND geography = ? AND kind = ?
       AND period_start <= ? AND period_end >= ?
     ORDER BY period_start`,
    [productId, geography, kind, endDate, startDate],
  )
  return rows.map((row) => {
    const compared = salesComparison(row)
    return {
      product_id: row.product_id,
      geography: row.geography,
      kind: row.kind,
      period_start: dateText(row.period_start),
      period_end: dateText(row.period_end),
      currency: row.currency,
      revenue: compared.revenue,
      target: compared.target,
      variance: compared.variance,
      shortfall: compared.shortfall,
      achievement_pct: compared.achievement_pct,
      units: Number(row.units),
      gross_margin: money(row.gross_margin),
      customer_count: Number(row.customer_count),
      data_as_of: dateText(row.data_as_of),
    }
  })
}

export async function insertRequirement({ projectId, title, body }) {
  const [result] = await pool.query(
    'INSERT INTO pbmp_requirements (project_slug, title, body, status) VALUES (?, ?, ?, ?)',
    [projectId, title, body || '', 'draft'],
  )
  return { id: result.insertId, project_id: projectId, title, status: 'draft' }
}

export async function insertRisk({ projectId, title, severity }) {
  const [result] = await pool.query(
    'INSERT INTO pbmp_risks (project_slug, title, severity, status) VALUES (?, ?, ?, ?)',
    [projectId, title, severity, 'open'],
  )
  return { id: result.insertId, project_id: projectId, title, severity, status: 'open' }
}

export async function updateRisk(id, status) {
  const [result] = await pool.query('UPDATE pbmp_risks SET status = ? WHERE id = ?', [status, id])
  return result.affectedRows
}

export async function updateProjectStatus(projectId, status) {
  const [result] = await pool.query('UPDATE pbmp_projects SET status = ? WHERE slug = ?', [status, projectId])
  return result.affectedRows
}

export async function projectIds() {
  const [rows] = await pool.query('SELECT slug FROM pbmp_projects ORDER BY id')
  return rows.map((row) => row.slug)
}

export function charterText(project, risks, benefits) {
  const view = projectJson(project)
  const riskLines = risks.map((risk) => `- ${risk.title} (${risk.severity}, ${risk.status})`)
  const benefitLines = benefits.map((benefit) => `- ${benefit.title}: ${benefit.amount} ${benefit.currency}`)
  return [
    `Charter: ${view.name}`,
    `Project id: ${view.project_id}`,
    `Status: ${view.status}`,
    `Owner: ${view.owner}`,
    `Budget: ${view.budget} ${view.currency}`,
    `Actual cost: ${view.actual_cost} ${view.currency}`,
    `Budget consumed: ${view.budget_consumed_pct}%`,
    `Schedule variance: ${view.schedule_variance_pct}%`,
    `Data as of: ${view.data_as_of}`,
    `Funding note: ${view.funding_recommendation}`,
    '',
    view.summary,
    '',
    'Risks:',
    ...(riskLines.length ? riskLines : ['- none stored']),
    '',
    'Benefits:',
    ...(benefitLines.length ? benefitLines : ['- none stored']),
  ].join('\n')
}

export const STATIC_RESOURCES = {
  'pbmp://standards/company-policy': [
    'PBMP company policy for model answers',
    '- Do not invent budget, actuals, risks, benefits, or sales.',
    '- Quote data_as_of from the tool result.',
    '- If a project id is not found, say so. Do not substitute a similar name.',
    '- Write tools save a row only when confirmed is true after the user agrees.',
  ].join('\n'),
  'pbmp://standards/business-case-template': [
    'Business case template',
    '1. Project id and name',
    '2. Problem',
    '3. Budget, actual cost, and data_as_of',
    '4. Top risks',
    '5. Expected benefit',
    '6. Recommendation: continue, pause, or stop',
  ].join('\n'),
  'pbmp://standards/architecture': [
    'PBMP architecture note',
    'The workbench chat is the MCP host.',
    'Business records live in MySQL tables pbmp_projects, pbmp_risks, pbmp_benefits, pbmp_sales, and pbmp_requirements.',
    'The model calls tools. It does not read those tables itself.',
  ].join('\n'),
  'pbmp://algorithms/customer-profitability/v3': [
    'Customer profitability v3',
    'profit = revenue - direct_cost - allocated_overhead',
    'margin_pct = profit / revenue when revenue is not zero',
    'This resource is the written rule. It is not a live calculation over customer rows.',
  ].join('\n'),
}

async function ensureKnowledgeRecords() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_knowledge (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      title VARCHAR(180) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      body TEXT NOT NULL,
      data_as_of DATE NULL
    )
  `)
  const [existing] = await pool.query('SELECT slug FROM pbmp_knowledge LIMIT 1')
  if (existing.length) return
  await pool.query(
    `INSERT INTO pbmp_knowledge (slug, title, kind, body, data_as_of) VALUES
      ('sales-review-policy', 'Sales review policy', 'policy', 'A sales review compares stored actual revenue with the stored target. PBMP calculates variance, shortfall, and achievement percent. The model must not invent a target or a shortfall.', '2026-04-02'),
      ('confidential-sales', 'Confidential sales access', 'policy', 'Stored sales figures are for an authenticated PBMP user. A customer channel must not receive another society''s sales. The language model does not decide this permission.', '2026-04-02'),
      ('product-manual-core', 'PBMP-CORE product manual', 'manual', 'PBMP-CORE is the stored sample product. Geography IN is the stored sample market. Actuals and forecasts are separate rows. Forecasts must not be presented as actuals.', '2026-04-02')`,
  )
}

export async function searchKnowledge(query, limit = 5) {
  await ensureKnowledgeRecords()
  const text = String(query || '').trim()
  const size = Math.min(Math.max(Number(limit) || 5, 1), 10)
  if (!text) {
    const [rows] = await pool.query(
      'SELECT slug, title, kind, body, data_as_of FROM pbmp_knowledge ORDER BY id LIMIT ?',
      [size],
    )
    return { query: '', source: 'stored', rows: rows.map(knowledgeJson) }
  }
  try {
    const rag = await searchKnowledgeRag(text, size)
    if (rag?.rows?.length) {
      return {
        ...rag,
        rows: rag.rows.map((row) => ({ ...knowledgeJson(row), score: row.score })),
      }
    }
  } catch {
    // Keep the stored LIKE search when embeddings are unavailable.
  }
  const cleaned = text.replace(/[%_]/g, '')
  const like = `%${cleaned}%`
  const [exact] = await pool.query(
    `SELECT slug, title, kind, body, data_as_of
     FROM pbmp_knowledge
     WHERE title LIKE ? OR body LIKE ? OR kind LIKE ?
     ORDER BY id
     LIMIT ?`,
    [like, like, like, size],
  )
  if (exact.length) return { query: text, source: 'stored', rows: exact.map(knowledgeJson) }
  const tokens = cleaned.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 4)
  if (!tokens.length) return { query: text, source: 'stored', rows: [] }
  const clauses = tokens.map(() => '(title LIKE ? OR body LIKE ? OR kind LIKE ?)').join(' OR ')
  const params = tokens.flatMap((token) => {
    const tokenLike = `%${token}%`
    return [tokenLike, tokenLike, tokenLike]
  })
  const [rows] = await pool.query(
    `SELECT slug, title, kind, body, data_as_of
     FROM pbmp_knowledge
     WHERE ${clauses}
     ORDER BY id
     LIMIT ?`,
    [...params, size],
  )
  return { query: text, source: 'stored', rows: rows.map(knowledgeJson) }
}

function knowledgeJson(row) {
  return {
    slug: row.slug,
    title: row.title,
    kind: row.kind,
    body: row.body,
    data_as_of: dateText(row.data_as_of),
  }
}

export async function logTool(name, args, resultText, isError) {
  try {
    await pool.query(
      'INSERT INTO pbmp_tool_log (tool_name, args_json, result_text, is_error) VALUES (?, ?, ?, ?)',
      [name, JSON.stringify(args || {}), String(resultText || '').slice(0, 4000), isError ? 1 : 0],
    )
  } catch {
    // A log failure must not hide the tool result.
  }
}
