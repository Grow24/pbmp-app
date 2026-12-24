import assert from 'node:assert/strict'
import test from 'node:test'
import {
  dealIdFromMessage,
  planSku,
  qualifyLead,
  summarizeDeal,
  triageTicket,
  wantsInventoryPlan,
  wantsLeadWork,
  wantsPatternAgent,
  wantsSdr,
  wantsStageHistory,
  wantsTicketTriage,
} from './pattern-agents.js'

test('detects the four pattern-agent questions', () => {
  assert.equal(wantsSdr('Run the SDR agent on the stored leads.'), true)
  assert.equal(wantsLeadWork('Run the SDR agent on the stored leads.'), false)
  assert.equal(wantsLeadWork('Qualify the stored leads and draft follow-ups.'), true)
  assert.equal(wantsStageHistory('Summarize the stage history for DEAL-21.'), true)
  assert.equal(wantsTicketTriage('Triage the incoming tickets.'), true)
  assert.equal(wantsInventoryPlan('Check inventory for shortages.'), true)
  assert.equal(wantsPatternAgent('list projects'), false)
  assert.equal(wantsTicketTriage('raise a ticket for the lobby light'), false)
})

test('qualifies a complete lead and flags incomplete or pricing records', () => {
  const hot = qualifyLead({
    lead_id: 'L-101',
    name: 'Meera Iyer',
    company: 'Northwind Clinics',
    email: 'meera@northwind.example',
    requirement: 'Need a workbench demo for 12 users',
  })
  assert.equal(hot.status, 'hot')
  assert.match(hot.draft, /was not sent/)

  const incomplete = qualifyLead({ lead_id: 'L-102', name: 'Kabir Shah', company: 'Incomplete Co' })
  assert.equal(incomplete.status, 'incomplete')
  assert.equal(incomplete.draft, '')

  const pricing = qualifyLead({
    lead_id: 'L-104',
    name: 'Rina Das',
    company: 'Harbor Retail',
    email: 'rina@harbor.example',
    requirement: 'Please send pricing for PBMP-CORE',
  })
  assert.equal(pricing.status, 'human_review')
})

test('summarizes deal stages and names the bottleneck', () => {
  const summary = summarizeDeal(
    { deal_id: 'DEAL-21', name: 'Northwind Clinics workbench', stage: 'proposal', amount: 480000, currency: 'INR' },
    [
      { stage: 'lead', entered_on: '2026-01-04', left_on: '2026-01-08', note: '' },
      { stage: 'qualified', entered_on: '2026-01-08', left_on: '2026-01-29', note: '' },
      { stage: 'proposal', entered_on: '2026-01-29', left_on: '', note: '' },
    ],
  )
  assert.equal(summary.bottlenecks.includes('qualified'), true)
  assert.match(summary.timeline, /qualified/)
  assert.equal(dealIdFromMessage('Summarize DEAL-21'), 'DEAL-21')
})

test('routes a high-risk ticket to the manager', () => {
  const high = triageTicket({
    ticket_id: 'T-1002',
    title: 'Legal threat after water leak',
    body: 'Resident said they will talk to a lawyer.',
    status: 'open',
  })
  assert.equal(high.queue, 'manager')
  assert.equal(high.priority, 'high')

  const normal = triageTicket({
    ticket_id: 'T-1001',
    title: 'Lift lobby light',
    body: '',
    status: 'open',
  })
  assert.equal(normal.queue, 'support')
})

test('flags a shortage and drafts a purchase without placing an order', () => {
  const short = planSku({
    sku: 'SKU-CORE',
    name: 'PBMP Core seat pack',
    on_hand: 12,
    reorder_point: 20,
    daily_usage: 3,
    incoming_qty: 0,
    unit: 'packs',
  })
  assert.equal(short.shortage, true)
  assert.equal(short.draft_purchase_qty > 0, true)
  assert.match(short.note, /No purchase order was placed/)

  const dead = planSku({
    sku: 'SKU-OLD',
    name: 'Retired demo kits',
    on_hand: 40,
    reorder_point: 5,
    daily_usage: 0,
    incoming_qty: 0,
    unit: 'kits',
  })
  assert.equal(dead.dead_stock, true)
})
