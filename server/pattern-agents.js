/** PBMP pattern agents adapted from public Zia Agents examples. They read stored demo records only. */

import { pool } from './db.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const HIGH_RISK = /\b(lawyer|legal|sue|court|fraud|data loss|threat|angry|unacceptable|escalate now)\b/i
const PRICING = /\b(price|pricing|quote|discount|how much|cost)\b/i

function text(value) {
  return String(value || '').trim()
}

function dateText(value) {
  if (!value) return ''
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${value.getFullYear()}-${month}-${day}`
  }
  return String(value).slice(0, 10)
}

function daysBetween(start, end) {
  const from = Date.parse(`${dateText(start)}T00:00:00Z`)
  const to = Date.parse(`${dateText(end)}T00:00:00Z`)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0
  return Math.round((to - from) / 86400000)
}

export function wantsSdr(message) {
  const value = text(message).toLowerCase()
  if (!value) return false
  return /\b(sdr agent|sales development|run the sdr|sdr on the stored leads)\b/.test(value)
}

export function wantsLeadWork(message) {
  const value = text(message).toLowerCase()
  if (!value) return false
  if (wantsSdr(value)) return false
  return /\b(qualify (the )?(stored )?leads?|lead qualification|follow-up draft|follow up draft|incoming leads?)\b/.test(value)
}

export function wantsStageHistory(message) {
  const value = text(message).toLowerCase()
  if (!value) return false
  return /\b(stage history|deal stage|stage summarizer|how (the |this )?deal (moved|progressed))\b/.test(value)
    || /\bdeal[- ]?\d+\b/.test(value) && /\b(stage|timeline|history)\b/.test(value)
}

export function wantsTicketTriage(message) {
  const value = text(message).toLowerCase()
  if (!value) return false
  return /\b(triage|ticket escalation|escalation agent|incoming tickets|high-risk tickets?)\b/.test(value)
}

export function wantsInventoryPlan(message) {
  const value = text(message).toLowerCase()
  if (!value) return false
  return /\b(inventory|stock levels?|shortage|reorder|dead stock|purchase plan)\b/.test(value)
}

export function wantsPatternAgent(message) {
  return wantsSdr(message) || wantsLeadWork(message) || wantsStageHistory(message) || wantsTicketTriage(message) || wantsInventoryPlan(message)
}

export function qualifyLead(lead) {
  const name = text(lead.name)
  const company = text(lead.company)
  const email = text(lead.email)
  const requirement = text(lead.requirement)
  const notes = text(lead.notes)
  const missing = []
  if (!name) missing.push('name')
  if (!email) missing.push('email')
  if (!requirement) missing.push('requirement')
  const flags = []
  if (missing.length) flags.push(`incomplete: ${missing.join(', ')}`)
  if (email && !EMAIL.test(email)) flags.push('invalid email')
  if (PRICING.test(`${requirement} ${notes}`)) flags.push('pricing question: send to a human')
  let status = 'contact_later'
  if (flags.some((item) => item.startsWith('incomplete') || item === 'invalid email')) status = 'incomplete'
  else if (!company && !requirement) status = 'junk'
  else if (flags.includes('pricing question: send to a human')) status = 'human_review'
  else if (company && requirement && EMAIL.test(email)) status = 'hot'
  const draft = status === 'hot'
    ? `Hello ${name}, thank you for asking about ${requirement}. A sales rep can follow up with ${company}. This draft is for approval and was not sent.`
    : status === 'human_review'
      ? `Hello ${name}, a person will answer the pricing question. This draft is for approval and was not sent.`
      : ''
  return {
    lead_id: lead.lead_id,
    name,
    company,
    email,
    status,
    flags,
    draft,
    source: 'stored',
  }
}

export function summarizeDeal(deal, stages) {
  const rows = (stages || []).map((stage) => {
    const days = daysBetween(stage.entered_on, stage.left_on || stage.entered_on)
    return {
      stage: stage.stage,
      entered_on: stage.entered_on,
      left_on: stage.left_on || '',
      days,
      bottleneck: days >= 14,
      note: stage.note || '',
    }
  })
  const bottlenecks = rows.filter((row) => row.bottleneck).map((row) => row.stage)
  const timeline = rows.map((row) => `${row.stage} (${row.days} day${row.days === 1 ? '' : 's'})`).join(' → ')
  return {
    deal_id: deal.deal_id,
    name: deal.name,
    current_stage: deal.stage,
    amount: Number(deal.amount) || 0,
    currency: deal.currency || 'INR',
    timeline,
    stages: rows,
    bottlenecks,
    recommendation: bottlenecks.length
      ? `The deal stayed longest in ${bottlenecks.join(', ')}. Review the owner and the next dated action.`
      : 'No stage lasted 14 days or more.',
    source: 'stored',
  }
}

export function triageTicket(ticket) {
  const title = text(ticket.title)
  const body = text(ticket.body)
  const haystack = `${title} ${body}`
  const high = HIGH_RISK.test(haystack)
  const incomplete = !title
  return {
    ticket_id: ticket.ticket_id,
    title,
    status: ticket.status,
    priority: high ? 'high' : 'normal',
    queue: high ? 'manager' : 'support',
    route: high ? 'Route to the manager. Do not close this from chat.' : 'Keep in the support queue.',
    flags: [
      incomplete ? 'incomplete title' : '',
      high ? 'high-risk language' : '',
    ].filter(Boolean),
    guidance: high
      ? 'Acknowledge the ticket, keep the stored words, and wait for the manager. Do not invent a legal answer.'
      : 'Reply from the stored ticket title and location. Do not invent a site visit.',
    source: 'stored',
  }
}

export function planSku(item) {
  const onHand = Number(item.on_hand) || 0
  const reorder = Number(item.reorder_point) || 0
  const daily = Number(item.daily_usage) || 0
  const incoming = Number(item.incoming_qty) || 0
  const coverDays = daily > 0 ? Math.round(((onHand + incoming) / daily) * 10) / 10 : null
  const shortage = onHand + incoming < reorder || (coverDays != null && coverDays < 7)
  const dead = daily === 0 && onHand > 0
  const suggest = shortage ? Math.max(reorder * 2 - onHand - incoming, reorder) : 0
  return {
    sku: item.sku,
    name: item.name,
    on_hand: onHand,
    reorder_point: reorder,
    daily_usage: daily,
    incoming_qty: incoming,
    cover_days: coverDays,
    shortage,
    dead_stock: dead,
    draft_purchase_qty: suggest,
    note: shortage
      ? `Draft only: consider buying ${suggest} ${item.unit || 'units'}. No purchase order was placed.`
      : dead
        ? 'Dead stock: no daily usage is stored. No purchase order was placed.'
        : 'Stock is above the stored reorder point.',
    source: 'stored',
  }
}

export async function ensurePatternRecords() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_leads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      lead_id VARCHAR(32) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL DEFAULT '',
      company VARCHAR(160) NOT NULL DEFAULT '',
      email VARCHAR(180) NOT NULL DEFAULT '',
      phone VARCHAR(40) NOT NULL DEFAULT '',
      source VARCHAR(80) NOT NULL DEFAULT '',
      requirement VARCHAR(240) NOT NULL DEFAULT '',
      notes VARCHAR(240) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'new'
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_deals (
      id INT AUTO_INCREMENT PRIMARY KEY,
      deal_id VARCHAR(32) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      stage VARCHAR(64) NOT NULL,
      amount DECIMAL(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'INR'
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_deal_stages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      deal_id VARCHAR(32) NOT NULL,
      stage VARCHAR(64) NOT NULL,
      entered_on DATE NOT NULL,
      left_on DATE NULL,
      note VARCHAR(240) NOT NULL DEFAULT '',
      INDEX idx_pbmp_deal_stages (deal_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_inventory (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sku VARCHAR(32) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      on_hand INT NOT NULL DEFAULT 0,
      reorder_point INT NOT NULL DEFAULT 0,
      daily_usage DECIMAL(10,2) NOT NULL DEFAULT 0,
      incoming_qty INT NOT NULL DEFAULT 0,
      unit VARCHAR(24) NOT NULL DEFAULT 'units'
    )
  `)
  await ensureTicketDetailColumns()

  const [lead] = await pool.query('SELECT lead_id FROM pbmp_leads WHERE lead_id = ? LIMIT 1', ['L-101'])
  if (!lead.length) {
    await pool.query(
      `INSERT INTO pbmp_leads (lead_id, name, company, email, phone, source, requirement, notes, status) VALUES
        ('L-101', 'Meera Iyer', 'Northwind Clinics', 'meera@northwind.example', '9000000101', 'website', 'Need a workbench demo for 12 users', 'Asked for a meeting next week', 'new'),
        ('L-102', 'Kabir Shah', 'Incomplete Co', '', '', 'event', '', 'Email was not captured', 'new'),
        ('L-103', 'Test Record', '', 'not-an-email', '', 'import', '', '', 'new'),
        ('L-104', 'Rina Das', 'Harbor Retail', 'rina@harbor.example', '9000000104', 'referral', 'Please send pricing for PBMP-CORE', 'Asked how much it costs', 'new')`,
    )
  }

  const [deal] = await pool.query('SELECT deal_id FROM pbmp_deals WHERE deal_id = ? LIMIT 1', ['DEAL-21'])
  if (!deal.length) {
    await pool.query(
      `INSERT INTO pbmp_deals (deal_id, name, stage, amount, currency) VALUES
        ('DEAL-21', 'Northwind Clinics workbench', 'proposal', 480000, 'INR')`,
    )
    await pool.query(
      `INSERT INTO pbmp_deal_stages (deal_id, stage, entered_on, left_on, note) VALUES
        ('DEAL-21', 'lead', '2026-01-04', '2026-01-08', 'Website enquiry stored.'),
        ('DEAL-21', 'qualified', '2026-01-08', '2026-01-29', 'Discovery stayed open for three weeks.'),
        ('DEAL-21', 'proposal', '2026-01-29', NULL, 'Proposal is waiting on the buyer.')`,
    )
  }

  const [sku] = await pool.query('SELECT sku FROM pbmp_inventory WHERE sku = ? LIMIT 1', ['SKU-CORE'])
  if (!sku.length) {
    await pool.query(
      `INSERT INTO pbmp_inventory (sku, name, on_hand, reorder_point, daily_usage, incoming_qty, unit) VALUES
        ('SKU-CORE', 'PBMP Core seat pack', 12, 20, 3, 0, 'packs'),
        ('SKU-SPARE', 'Spare labels', 80, 15, 1, 10, 'boxes'),
        ('SKU-OLD', 'Retired demo kits', 40, 5, 0, 0, 'kits')`,
    )
  }

  const [ticket] = await pool.query(
    'SELECT ticket_id FROM pbmp_tickets WHERE society_id = ? AND ticket_id = ? LIMIT 1',
    ['local', 'T-1002'],
  )
  if (!ticket.length) {
    await pool.query(
      `INSERT INTO pbmp_tickets (society_id, ticket_id, title, status, location, opened_by, body, priority) VALUES
        ('local', 'T-1002', 'Legal threat after water leak', 'open', 'B wing', 'desk', 'Resident said they will talk to a lawyer if this is not fixed today.', 'high'),
        ('local', 'T-1003', 'Parking sticker reprint', 'open', 'Gate 2', 'desk', 'Member asked for a replacement sticker.', 'normal')`,
    )
  }
}

async function ensureTicketDetailColumns() {
  const [columns] = await pool.query(
    `SELECT COLUMN_NAME AS name
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pbmp_tickets'`,
  )
  const names = new Set(columns.map((row) => row.name))
  if (!names.has('body')) {
    await pool.query("ALTER TABLE pbmp_tickets ADD COLUMN body VARCHAR(240) NOT NULL DEFAULT '' AFTER title")
  }
  if (!names.has('priority')) {
    await pool.query("ALTER TABLE pbmp_tickets ADD COLUMN priority VARCHAR(16) NOT NULL DEFAULT 'normal' AFTER status")
  }
}

function sdrLead(lead) {
  const qualified = qualifyLead(lead)
  const notes = text(lead.notes)
  const objection = /\b(price|pricing|cost|later|not now|budget|competitor)\b/i.test(`${lead.requirement || ''} ${notes}`)
  return {
    ...qualified,
    research: [lead.company, lead.source, lead.requirement, notes].map(text).filter(Boolean).join(' · ') || 'No stored notes to research.',
    objection_draft: objection && qualified.status !== 'incomplete'
      ? `Hello ${qualified.name || 'there'}, I noted the concern in the stored lead. A sales rep can answer it. This draft is for approval and was not sent.`
      : '',
    proposed_crm_status: qualified.status,
    meeting_draft: qualified.status === 'hot'
      ? `Propose a follow-up meeting with ${qualified.name} at ${qualified.company}. The meeting was not booked.`
      : '',
  }
}

export async function qualifyStoredLeads() {
  await ensurePatternRecords()
  const [rows] = await pool.query(
    'SELECT lead_id, name, company, email, phone, source, requirement, notes, status FROM pbmp_leads ORDER BY id',
  )
  const leads = rows.map(qualifyLead)
  return {
    agent: 'Lead Qualification & Follow-Up Draft',
    guardrail: 'Drafts are for approval. No email was sent. Incomplete records stay flagged.',
    leads,
    source: 'stored',
  }
}

export async function runStoredSdr() {
  await ensurePatternRecords()
  const [rows] = await pool.query(
    'SELECT lead_id, name, company, email, phone, source, requirement, notes, status FROM pbmp_leads ORDER BY id',
  )
  return {
    agent: 'Sales Development Representative',
    guardrail: 'CRM status is only proposed. No email was sent and no meeting was booked.',
    leads: rows.map(sdrLead),
    source: 'stored',
  }
}

export async function summarizeStoredDeal(dealId) {
  await ensurePatternRecords()
  const selected = text(dealId).toUpperCase() || 'DEAL-21'
  const [deals] = await pool.query(
    'SELECT deal_id, name, stage, amount, currency FROM pbmp_deals WHERE deal_id = ? LIMIT 1',
    [selected],
  )
  if (!deals.length) {
    return { error: `No stored deal found for id "${selected}". Use DEAL-21. Do not guess another id.`, source: 'stored' }
  }
  const [stages] = await pool.query(
    'SELECT stage, entered_on, left_on, note FROM pbmp_deal_stages WHERE deal_id = ? ORDER BY entered_on, id',
    [selected],
  )
  return {
    agent: 'Stage History Summarizer',
    ...summarizeDeal(deals[0], stages.map((row) => ({
      ...row,
      entered_on: dateText(row.entered_on),
      left_on: dateText(row.left_on),
    }))),
  }
}

export async function triageStoredTickets(society = 'local') {
  await ensurePatternRecords()
  const [rows] = await pool.query(
    'SELECT ticket_id, title, status, location, opened_by, body, priority FROM pbmp_tickets WHERE society_id = ? ORDER BY id',
    [society],
  )
  return {
    agent: 'Ticket Escalation & Triage',
    guardrail: 'High-risk tickets go to the manager. Chat does not close or legally answer them.',
    tickets: rows.map(triageTicket),
    source: 'stored',
  }
}

export async function planStoredInventory() {
  await ensurePatternRecords()
  const [rows] = await pool.query(
    'SELECT sku, name, on_hand, reorder_point, daily_usage, incoming_qty, unit FROM pbmp_inventory ORDER BY id',
  )
  const items = rows.map(planSku)
  return {
    agent: 'Inventory Intelligence Planner',
    guardrail: 'Shortage drafts are suggestions. No purchase order was placed.',
    items,
    shortages: items.filter((item) => item.shortage).map((item) => item.sku),
    source: 'stored',
  }
}

export function dealIdFromMessage(message) {
  const match = text(message).toUpperCase().match(/\bDEAL[- ]?(\d+)\b/)
  return match ? `DEAL-${match[1]}` : 'DEAL-21'
}

export async function runPatternAgent(message) {
  if (wantsSdr(message)) return runStoredSdr()
  if (wantsLeadWork(message)) return qualifyStoredLeads()
  if (wantsStageHistory(message)) return summarizeStoredDeal(dealIdFromMessage(message))
  if (wantsTicketTriage(message)) return triageStoredTickets('local')
  if (wantsInventoryPlan(message)) return planStoredInventory()
  return { error: 'No pattern agent matched this question.' }
}

export function patternReportText(result) {
  return JSON.stringify(result, null, 2)
}
