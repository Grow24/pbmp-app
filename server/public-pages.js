/** Public stored-record pages. Figures come from MySQL rows only. */

import { runtimeOverrides } from './catalog.js'
import { pool } from './db.js'
import { buildUsageSnapshot } from './openai-usage.js'
import { getProject, getStoredProduct, listPayments, projectJson, searchStoredProducts } from './mcp-records.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    html, body { max-width: 100%; }
    body { margin: 0; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #f5f7fa; color: #1f2937; }
    main { box-sizing: border-box; width: 100%; max-width: 720px; margin: 0 auto; padding: 28px 18px 48px; }
    a { color: #1d4f86; }
    h1 { font-size: 22px; margin: 0 0 8px; }
    h1, h2, p, li, dd { overflow-wrap: anywhere; }
    p, li { font-size: 15px; line-height: 1.5; }
    .card { box-sizing: border-box; max-width: 100%; }
    .note { color: #52606d; }
    .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px 18px; margin-top: 16px; }
    dt { color: #6b7280; font-size: 12px; margin-top: 10px; }
    dd { margin: 2px 0 0; }
  </style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`
}

function missing(res, title, text) {
  res.status(404).type('html').send(page(title, `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p><p><a href="/help">PBMP help</a></p>`))
}

export function registerPublicPages(app) {
  app.get('/help', async (_req, res) => {
    let products = []
    try {
      products = await searchStoredProducts('')
    } catch {
      products = []
    }
    const productLinks = products.map((id) => `<li><a href="/products/${escapeHtml(id)}">${escapeHtml(id)}</a></li>`).join('')
    res.type('html').send(page('PBMP help', `
      <h1>PBMP help</h1>
      <p class="note">This page lists real PBMP pages. Stored figures are demo records, not a live finance feed.</p>
      <div class="card">
        <p><a href="/">Open the workbench dashboard</a></p>
        <p><a href="/admin">Open admin</a></p>
        <p><a href="/projects/alpha">Open stored project alpha</a></p>
        <p><a href="/payments/A-101">Open stored payment record A-101</a></p>
        <p><a href="https://payment.grow24.ai">Open PBMP subscription checkout</a></p>
        <p><a href="/usage">Open token usage</a></p>
      </div>
      <div class="card">
        <h2>Stored products</h2>
        ${productLinks ? `<ul>${productLinks}</ul>` : '<p>No stored product is saved.</p>'}
      </div>
      <div class="card">
        <h2>WhatsApp</h2>
        <p>Send a stored question, or choose a stored question from the menu. Help page, project page, and product search open these stored pages. Send dashboard or open dashboard for a preview image and a button that opens the real workbench page. Payment page and checkout open the PBMP subscription payment page. A successful checkout can move real money. Payment record opens the stored payment record. Send token usage or remaining balance to read the usage report. Send Tool Math.js##(Sum(3,4)) to call a function inside a library. Send Bacalhau to see the PBMP Execution Manager. Bacalhau run splits a job across Bacalhau compute nodes, and Bacalhau local keeps the work on this machine.</p>
      </div>
    `))
  })

  app.get('/usage', async (_req, res) => {
    let snapshot = null
    try {
      snapshot = await buildUsageSnapshot(pool, process.env, runtimeOverrides().key)
    } catch {
      snapshot = null
    }
    if (!snapshot) {
      return missing(res, 'Usage unavailable', 'Token usage could not be read just now.')
    }
    const recorded = (label, totals) => `
      <div class="card">
        <h2>${escapeHtml(label)}</h2>
        <dl>
          <dt>Requests</dt><dd>${escapeHtml(totals.requests)}</dd>
          <dt>Input tokens</dt><dd>${escapeHtml(totals.promptTokens)}</dd>
          <dt>Output tokens</dt><dd>${escapeHtml(totals.completionTokens)}</dd>
          <dt>Total tokens</dt><dd>${escapeHtml(totals.totalTokens)}</dd>
        </dl>
      </div>`
    const org = snapshot.organization?.ok && snapshot.organization.week
      ? `${snapshot.organization.today
           ? recorded('OpenAI organization today', snapshot.organization.today)
           : '<div class="card"><p>OpenAI organization usage for today was not returned.</p></div>'}
         ${recorded('OpenAI organization in the last 7 days', snapshot.organization.week)}
         <div class="card"><p>${snapshot.organization.costWeek
           ? `Organization cost in the last 7 days: ${escapeHtml(snapshot.organization.costWeek.amount)} ${escapeHtml(snapshot.organization.costWeek.currency)}.`
           : 'Organization cost was not returned for the last 7 days.'}</p></div>`
      : `<div class="card"><p>OpenAI organization usage was not returned. The chat key did not return that report, and an admin usage key is not set on this server.</p></div>`
    const balance = snapshot.balance?.ok && snapshot.balance.available != null
      ? `<div class="card"><h2>Remaining balance</h2><p>OpenAI returned ${escapeHtml(snapshot.balance.available)}.</p></div>`
      : `<div class="card"><h2>Remaining balance</h2><p>Remaining balance was not returned by OpenAI. This page shows tokens and cost only when those figures are returned.</p></div>`
    res.type('html').send(page('Token usage', `
      <h1>Token usage</h1>
      <p class="note">Counts are in UTC. PBMP recorded counts start from calls this server saved. Checked at ${escapeHtml(snapshot.checkedAt)}.</p>
      ${recorded('PBMP recorded today', snapshot.recordedToday)}
      ${recorded('PBMP recorded in the last 7 days', snapshot.recordedWeek)}
      ${org}
      ${balance}
      <p><a href="/help">PBMP help</a></p>
    `))
  })

  app.get('/projects/:slug', async (req, res) => {
    const slug = String(req.params.slug || '').trim()
    const project = await getProject(slug)
    if (!project) return missing(res, 'Project not found', 'No stored project is saved for this page.')
    const view = projectJson(project)
    res.type('html').send(page(view.name, `
      <h1>${escapeHtml(view.name)}</h1>
      <p class="note">Stored demo project. Data as of ${escapeHtml(view.data_as_of)}. This is not a live finance feed.</p>
      <div class="card">
        <dl>
          <dt>Project id</dt><dd>${escapeHtml(view.project_id)}</dd>
          <dt>Status</dt><dd>${escapeHtml(view.status)}</dd>
          <dt>Owner</dt><dd>${escapeHtml(view.owner)}</dd>
          <dt>Budget</dt><dd>${escapeHtml(view.budget)} ${escapeHtml(view.currency)}</dd>
          <dt>Actual cost</dt><dd>${escapeHtml(view.actual_cost)} ${escapeHtml(view.currency)}</dd>
          <dt>Schedule variance</dt><dd>${escapeHtml(view.schedule_variance_pct)}%</dd>
          <dt>Summary</dt><dd>${escapeHtml(view.summary)}</dd>
        </dl>
      </div>
      <p><a href="/help">PBMP help</a></p>
    `))
  })

  app.get('/products/:id', async (req, res) => {
    const product = await getStoredProduct(req.params.id)
    if (!product) return missing(res, 'Product not found', 'No stored product is saved for this page.')
    const rows = product.rows.map((row) => `
      <div class="card">
        <dl>
          <dt>Kind</dt><dd>${escapeHtml(row.kind)}</dd>
          <dt>Geography</dt><dd>${escapeHtml(row.geography)}</dd>
          <dt>Period</dt><dd>${escapeHtml(row.period_start)} to ${escapeHtml(row.period_end)}</dd>
          <dt>Revenue</dt><dd>${escapeHtml(row.revenue)} ${escapeHtml(row.currency)}</dd>
          <dt>Units</dt><dd>${escapeHtml(row.units)}</dd>
          <dt>Gross margin</dt><dd>${escapeHtml(row.gross_margin)} ${escapeHtml(row.currency)}</dd>
          <dt>Customers</dt><dd>${escapeHtml(row.customer_count)}</dd>
          <dt>Data as of</dt><dd>${escapeHtml(row.data_as_of)}</dd>
        </dl>
      </div>`).join('')
    res.type('html').send(page(product.product_id, `
      <h1>${escapeHtml(product.product_id)}</h1>
      <p class="note">${escapeHtml(product.note)}</p>
      ${rows}
      <p><a href="/help">PBMP help</a></p>
    `))
  })

  app.get('/payments/:unit', async (req, res) => {
    const unit = String(req.params.unit || '').trim().toUpperCase()
    const payments = await listPayments('local', unit)
    const rows = payments.payments || []
    if (!rows.length) return missing(res, 'Payment not found', 'No stored payment is saved for this unit.')
    const cards = rows.map((row) => `
      <div class="card">
        <dl>
          <dt>Unit</dt><dd>${escapeHtml(row.unit_id)}</dd>
          <dt>Amount</dt><dd>${escapeHtml(row.amount)} ${escapeHtml(row.currency)}</dd>
          <dt>Paid on</dt><dd>${escapeHtml(row.paid_on)}</dd>
          <dt>Note</dt><dd>${escapeHtml(row.note)}</dd>
        </dl>
      </div>`).join('')
    res.type('html').send(page(`Payment ${unit}`, `
      <h1>Stored payment ${escapeHtml(unit)}</h1>
      <p class="note">Stored demo payment. This is not a live receipt and not a checkout.</p>
      ${cards}
      <p><a href="/help">PBMP help</a></p>
    `))
  })
}
