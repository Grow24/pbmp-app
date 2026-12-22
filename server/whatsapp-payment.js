/** Create a Razorpay payment link for a WhatsApp chat and confirm a successful payment. */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const MIN_PAYMENT_PAISE = 9900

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

function cleanSender(sender) {
  return String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
}

export function wantsWhatsAppPayment(text) {
  return /^payment[.!]?$/i.test(String(text || '').trim())
}

export function paymentAmountPaise(env = process.env) {
  const raw = Number(envFirst(env, ['PBMP_PAYMENT_AMOUNT_PAISE']))
  if (!Number.isFinite(raw) || raw < MIN_PAYMENT_PAISE) return MIN_PAYMENT_PAISE
  return Math.round(raw)
}

export function paymentPublicBase(env = process.env) {
  return (envFirst(env, ['PBMP_PUBLIC_URL']) || 'https://www.pbmp.grow24.ai').replace(/\/+$/, '')
}

export function razorpayConfigured(env = process.env) {
  return Boolean(envFirst(env, ['RAZORPAY_KEY_ID']) && envFirst(env, ['RAZORPAY_KEY_SECRET']))
}

export function paymentMissingKeysReply() {
  return 'Razorpay keys are not set on this server, so the payment link was not created.'
}

export function paymentLinkReply(link, amountPaise = MIN_PAYMENT_PAISE) {
  const rupees = Math.round(Number(amountPaise) || MIN_PAYMENT_PAISE) / 100
  return [
    `Test payment amount is Rs ${rupees}.`,
    'Open this Razorpay link on WhatsApp and complete the payment:',
    String(link || '').trim(),
    'A successful payment can move real money if live Razorpay keys are configured.',
    'After the payment succeeds, PBMP will send a confirmation on this WhatsApp chat.',
  ].join('\n')
}

export function paymentSuccessReply(payment) {
  const rupees = Math.round(Number(payment?.amountPaise) || MIN_PAYMENT_PAISE) / 100
  const paymentId = String(payment?.paymentId || '').trim()
  return [
    'Payment successful.',
    `PBMP received Rs ${rupees}.`,
    paymentId ? `Payment id: ${paymentId}` : '',
  ].filter(Boolean).join('\n')
}

const CHECKOUT_REF = /^[a-f0-9]{32,64}$/
const CHECKOUT_PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/

export function whatsappCheckoutUrl(ref) {
  const token = String(ref || '').trim().toLowerCase()
  if (!CHECKOUT_REF.test(token)) return ''
  return `https://payment.grow24.ai/?wa=${token}`
}

export function paymentCheckoutReply(url) {
  return [
    'Open the PBMP checkout and complete the payment:',
    'https://payment.grow24.ai/',
    String(url || '').trim(),
    'A successful checkout can move real money.',
    'After the payment succeeds, this WhatsApp chat will receive the amount paid and who paid.',
  ].filter(Boolean).join('\n')
}

export function paymentCheckoutButton(url) {
  return {
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: 'Open the PBMP checkout.' },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: 'Open checkout',
          url: String(url || '').trim(),
        },
      },
    },
  }
}

export function checkoutSuccessReply(receipt) {
  const amount = Number(receipt?.amountPaise)
  const rupees = Number.isFinite(amount) ? (amount / 100).toFixed(2) : ''
  const payer = String(receipt?.payerName || '').trim()
  const paidTo = String(receipt?.paidTo || 'PBMP').trim() || 'PBMP'
  const organization = String(receipt?.organization || '').trim()
  const paymentId = String(receipt?.paymentId || '').trim()
  return [
    'Payment successful.',
    rupees ? `Amount paid: Rs ${rupees}.` : '',
    payer ? `Paid by: ${payer}.` : '',
    `Paid to: ${paidTo}.`,
    organization ? `Organisation: ${organization}.` : '',
    paymentId ? `Payment id: ${paymentId}.` : '',
  ].filter(Boolean).join('\n')
}

export function readCheckoutNotify(body) {
  const paymentId = String(body?.paymentId || '').trim()
  const whatsappRef = String(body?.whatsappRef || '').trim().toLowerCase()
  if (!CHECKOUT_PAYMENT_ID.test(paymentId) || !CHECKOUT_REF.test(whatsappRef)) return null
  return { paymentId, whatsappRef }
}

export async function fetchCheckoutReceipt(paymentId, whatsappRef, fetchImpl = fetch) {
  const notify = readCheckoutNotify({ paymentId, whatsappRef })
  if (!notify) return null
  const response = await fetchImpl(
    `https://payment.grow24.ai/api/whatsapp-receipts/${encodeURIComponent(notify.paymentId)}?ref=${encodeURIComponent(notify.whatsappRef)}`,
    { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) },
  )
  if (!response.ok) return null
  const body = await response.json()
  if (String(body?.status || '') !== 'captured') return null
  if (String(body?.paymentId || '') !== notify.paymentId) return null
  if (String(body?.whatsappRef || '').toLowerCase() !== notify.whatsappRef) return null
  const amountPaise = Number(body?.amountPaise)
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) return null
  return {
    paymentId: notify.paymentId,
    whatsappRef: notify.whatsappRef,
    amountPaise,
    payerName: String(body?.payerName || '').trim().slice(0, 80),
    organization: String(body?.organization || '').trim().slice(0, 80),
    paidTo: String(body?.paidTo || 'PBMP').trim().slice(0, 80) || 'PBMP',
  }
}

export function paymentLinkButton(link) {
  return {
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: 'Open the Razorpay payment link.' },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: 'Pay Rs 99',
          url: String(link || '').trim(),
        },
      },
    },
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8')
  const b = Buffer.from(String(right || ''), 'utf8')
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

export function verifyPaymentLinkCallback(query, secret) {
  const paymentId = String(query?.razorpay_payment_id || '').trim()
  const linkId = String(query?.razorpay_payment_link_id || '').trim()
  const referenceId = String(query?.razorpay_payment_link_reference_id || '').trim()
  const status = String(query?.razorpay_payment_link_status || '').trim()
  const signature = String(query?.razorpay_signature || '').trim()
  if (!paymentId || !linkId || !referenceId || !status || !signature || !secret) return false
  const expected = createHmac('sha256', secret)
    .update(`${linkId}|${referenceId}|${status}|${paymentId}`)
    .digest('hex')
  return safeEqual(expected, signature)
}

export function verifyRazorpayWebhook(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  return safeEqual(expected, signature)
}

export function readPaymentLinkPaidEvent(body) {
  if (!body || body.event !== 'payment_link.paid') return null
  const link = body?.payload?.payment_link?.entity || {}
  const payment = body?.payload?.payment?.entity || {}
  const linkId = String(link.id || '').trim()
  const referenceId = String(link.reference_id || '').trim()
  const paymentId = String(payment.id || '').trim()
  const amountPaise = Number(payment.amount || link.amount || 0)
  const status = String(payment.status || link.status || '').trim().toLowerCase()
  if (!linkId || !paymentId) return null
  return {
    linkId,
    referenceId,
    paymentId,
    amountPaise,
    paid: status === 'captured' || status === 'paid' || String(link.status || '').toLowerCase() === 'paid',
  }
}

export async function ensureWhatsAppCheckoutSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_checkout_sessions (
      checkout_ref VARCHAR(64) PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'open',
      payment_id VARCHAR(40) NULL,
      amount_paise INT NULL,
      payer_name VARCHAR(80) NULL,
      paid_to VARCHAR(80) NULL,
      notified_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY sender_created (sender, created_at)
    )
  `)
}

export async function startWhatsAppCheckout(pool, sender) {
  const who = cleanSender(sender)
  if (!who) return { ok: false, url: '', response: 'The checkout link could not be created for this chat.' }
  await ensureWhatsAppCheckoutSchema(pool)
  const checkoutRef = randomBytes(16).toString('hex')
  const url = whatsappCheckoutUrl(checkoutRef)
  await pool.query(
    `INSERT INTO whatsapp_checkout_sessions (checkout_ref, sender, status) VALUES (?, ?, 'open')`,
    [checkoutRef, who],
  )
  return { ok: true, checkoutRef, url, response: paymentCheckoutReply(url) }
}

async function findCheckoutSession(pool, checkoutRef) {
  await ensureWhatsAppCheckoutSchema(pool)
  const [rows] = await pool.query(
    'SELECT * FROM whatsapp_checkout_sessions WHERE checkout_ref = ? LIMIT 1',
    [String(checkoutRef || '').slice(0, 64)],
  )
  return rows[0] || null
}

export async function notifyWhatsAppCheckoutSuccess(pool, receipt, env = process.env, fetchImpl = fetch) {
  const row = await findCheckoutSession(pool, receipt?.whatsappRef)
  if (!row) return { ok: false, sent: false }
  if (row.notified_at && row.payment_id && row.payment_id === receipt.paymentId) {
    return { ok: true, sent: false, duplicate: true, row }
  }
  if (row.payment_id && row.payment_id !== receipt.paymentId) {
    return { ok: false, sent: false, error: 'payment_mismatch' }
  }
  await pool.query(
    `UPDATE whatsapp_checkout_sessions
     SET status = 'paid', payment_id = ?, amount_paise = ?, payer_name = ?, paid_to = ?
     WHERE checkout_ref = ?`,
    [
      String(receipt.paymentId || '').slice(0, 40),
      Math.round(Number(receipt.amountPaise) || 0),
      String(receipt.payerName || '').slice(0, 80),
      String(receipt.paidTo || 'PBMP').slice(0, 80),
      row.checkout_ref,
    ],
  )
  const response = checkoutSuccessReply(receipt)
  const sent = await sendWhatsAppPaymentText(row.sender, response, env, fetchImpl)
  if (sent.ok) {
    await pool.query(
      `UPDATE whatsapp_checkout_sessions
       SET notified_at = CURRENT_TIMESTAMP
       WHERE checkout_ref = ? AND notified_at IS NULL`,
      [row.checkout_ref],
    )
  }
  return { ok: true, sent: Boolean(sent.ok), duplicate: false, row, response }
}

export async function ensureWhatsAppPaymentSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_payments (
      reference_id VARCHAR(40) PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      amount_paise INT NOT NULL,
      payment_link_id VARCHAR(40) NULL,
      payment_link_url TEXT NULL,
      payment_id VARCHAR(40) NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'created',
      notified_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY sender_created (sender, created_at),
      KEY payment_link_id (payment_link_id)
    )
  `)
}

function basicAuth(env) {
  const id = envFirst(env, ['RAZORPAY_KEY_ID'])
  const secret = envFirst(env, ['RAZORPAY_KEY_SECRET'])
  return `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`
}

async function razorpayRequest(path, env, fetchImpl, init = {}) {
  const response = await fetchImpl(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: basicAuth(env),
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(20000),
  })
  const text = await response.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!response.ok) {
    const message = payload?.error?.description || payload?.error?.reason || 'Razorpay did not create this payment.'
    const error = new Error(String(message).slice(0, 180))
    error.status = response.status
    throw error
  }
  return payload
}

export async function createWhatsAppPaymentLink(pool, sender, env = process.env, fetchImpl = fetch) {
  const who = cleanSender(sender)
  if (!who) return { ok: false, response: 'The payment link could not be created for this chat.' }
  if (!razorpayConfigured(env)) return { ok: false, response: paymentMissingKeysReply() }
  await ensureWhatsAppPaymentSchema(pool)
  const amountPaise = paymentAmountPaise(env)
  const referenceId = `pbmp${Date.now()}${randomBytes(3).toString('hex')}`.slice(0, 40)
  const contact = who.replace(/[^\d]/g, '')
  const body = {
    amount: amountPaise,
    currency: 'INR',
    accept_partial: false,
    description: 'PBMP test payment',
    reference_id: referenceId,
    reminder_enable: false,
    notify: { sms: false, email: false },
    notes: { whatsapp_sender: who },
    callback_url: `${paymentPublicBase(env)}/payments/whatsapp/return`,
    callback_method: 'get',
  }
  if (contact.length >= 8 && contact.length <= 15) body.customer = { contact: `+${contact}` }
  const created = await razorpayRequest('/payment_links', env, fetchImpl, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  const linkId = String(created?.id || '').trim()
  const url = String(created?.short_url || created?.url || '').trim()
  if (!linkId || !/^https:\/\//i.test(url)) {
    return { ok: false, response: 'Razorpay did not return a payment link.' }
  }
  await pool.query(
    `INSERT INTO whatsapp_payments
      (reference_id, sender, amount_paise, payment_link_id, payment_link_url, status)
     VALUES (?, ?, ?, ?, ?, 'created')`,
    [referenceId, who, amountPaise, linkId.slice(0, 40), url],
  )
  return {
    ok: true,
    referenceId,
    linkId,
    url,
    amountPaise,
    response: paymentLinkReply(url, amountPaise),
  }
}

async function findPayment(pool, { referenceId, linkId }) {
  await ensureWhatsAppPaymentSchema(pool)
  if (referenceId) {
    const [rows] = await pool.query(
      'SELECT * FROM whatsapp_payments WHERE reference_id = ? LIMIT 1',
      [String(referenceId).slice(0, 40)],
    )
    if (rows[0]) return rows[0]
  }
  if (linkId) {
    const [rows] = await pool.query(
      'SELECT * FROM whatsapp_payments WHERE payment_link_id = ? LIMIT 1',
      [String(linkId).slice(0, 40)],
    )
    if (rows[0]) return rows[0]
  }
  return null
}

export async function markWhatsAppPaymentPaid(pool, paid) {
  const row = await findPayment(pool, paid)
  if (!row) return { ok: false, row: null, alreadyNotified: false }
  if (Number(paid.amountPaise) < MIN_PAYMENT_PAISE || Number(paid.amountPaise) < Number(row.amount_paise)) {
    return { ok: false, row, alreadyNotified: false, error: 'amount_too_low' }
  }
  await pool.query(
    `UPDATE whatsapp_payments
     SET status = 'paid', payment_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE reference_id = ?`,
    [String(paid.paymentId || '').slice(0, 40), row.reference_id],
  )
  return {
    ok: true,
    alreadyNotified: Boolean(row.notified_at),
    row: {
      ...row,
      status: 'paid',
      payment_id: paid.paymentId,
      amountPaise: row.amount_paise,
      paymentId: paid.paymentId,
      sender: row.sender,
    },
  }
}

export async function markWhatsAppPaymentNotified(pool, referenceId) {
  await pool.query(
    `UPDATE whatsapp_payments
     SET notified_at = CURRENT_TIMESTAMP
     WHERE reference_id = ? AND notified_at IS NULL`,
    [String(referenceId || '').slice(0, 40)],
  )
}

export async function fetchPaidPaymentLink(linkId, env = process.env, fetchImpl = fetch) {
  const id = String(linkId || '').trim()
  if (!id || !razorpayConfigured(env)) return null
  const link = await razorpayRequest(`/payment_links/${encodeURIComponent(id)}`, env, fetchImpl)
  const payments = Array.isArray(link?.payments) ? link.payments : []
  const captured = payments.find((item) => String(item?.status || '').toLowerCase() === 'captured') || payments[0]
  const amountPaise = Number(captured?.amount || link?.amount_paid || link?.amount || 0)
  return {
    linkId: String(link?.id || id),
    referenceId: String(link?.reference_id || ''),
    paymentId: String(captured?.payment_id || captured?.id || ''),
    amountPaise,
    paid: String(link?.status || '').toLowerCase() === 'paid',
  }
}

export async function sendWhatsAppPaymentText(to, text, env = process.env, fetchImpl = fetch) {
  const token = envFirst(env, ['WHATSAPP_TOKEN'])
  const phoneId = envFirst(env, ['WHATSAPP_PHONE_NUMBER_ID'])
  const digits = String(to || '').replace(/[^\d]/g, '')
  if (!token || !phoneId || digits.length < 8) return { ok: false }
  const response = await fetchImpl(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: digits,
      type: 'text',
      text: { body: String(text || '').slice(0, 3500) },
    }),
    signal: AbortSignal.timeout(20000),
  })
  return { ok: response.ok }
}

export async function notifyWhatsAppPaymentSuccess(pool, paid, env = process.env, fetchImpl = fetch) {
  const marked = await markWhatsAppPaymentPaid(pool, paid)
  if (!marked.ok || !marked.row) return { ok: false, sent: false }
  if (marked.alreadyNotified) return { ok: true, sent: false, duplicate: true, row: marked.row }
  const response = paymentSuccessReply(marked.row)
  const sent = await sendWhatsAppPaymentText(marked.row.sender, response, env, fetchImpl)
  if (sent.ok) await markWhatsAppPaymentNotified(pool, marked.row.reference_id)
  return { ok: true, sent: Boolean(sent.ok), duplicate: false, row: marked.row, response }
}

export function registerWhatsAppPaymentRoutes(app, pool, env = process.env) {
  app.post('/api/payments/checkout/notify', async (req, res) => {
    const notify = readCheckoutNotify(req.body)
    if (!notify) return res.status(400).json({ ok: false, error: 'invalid_checkout_notice' })
    try {
      const receipt = await fetchCheckoutReceipt(notify.paymentId, notify.whatsappRef)
      if (!receipt) return res.status(404).json({ ok: false, error: 'receipt_not_found' })
      const result = await notifyWhatsAppCheckoutSuccess(pool, receipt, env)
      if (!result.ok) return res.status(404).json({ ok: false, error: 'checkout_not_found' })
      if (result.sent === false && !result.duplicate) {
        return res.status(500).json({ ok: false, error: 'whatsapp_notify_failed' })
      }
      return res.json({ ok: true, duplicate: Boolean(result.duplicate) })
    } catch (error) {
      console.error('WhatsApp checkout notice failed', error?.message || error)
      return res.status(500).json({ ok: false, error: 'checkout_notify_failed' })
    }
  })

  app.post('/api/payments/razorpay/webhook', async (req, res) => {
    const secret = envFirst(env, ['RAZORPAY_WEBHOOK_SECRET'])
    const raw = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from('')
    const signature = String(req.get('x-razorpay-signature') || '')
    if (!secret) return res.status(503).json({ ok: false, error: 'webhook_not_configured' })
    if (!verifyRazorpayWebhook(raw, signature, secret)) {
      return res.status(400).json({ ok: false, error: 'invalid_webhook_signature' })
    }
    let body = req.body
    if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) {
      try {
        body = JSON.parse(raw.toString('utf8'))
      } catch {
        return res.status(400).json({ ok: false, error: 'invalid_webhook_body' })
      }
    }
    const paid = readPaymentLinkPaidEvent(body)
    if (!paid) return res.json({ ok: true, ignored: true })
    if (!paid.paid) return res.json({ ok: true, ignored: true })
    try {
      const result = await notifyWhatsAppPaymentSuccess(pool, paid, env)
      if (result.ok && result.sent === false && !result.duplicate) {
        return res.status(500).json({ ok: false, error: 'whatsapp_notify_failed' })
      }
      return res.json({ ok: true, duplicate: Boolean(result.duplicate) })
    } catch (error) {
      console.error('Razorpay WhatsApp payment webhook failed', error?.message || error)
      return res.status(500).json({ ok: false, error: 'webhook_failed' })
    }
  })

  app.get('/payments/whatsapp/return', async (req, res) => {
    const secret = envFirst(env, ['RAZORPAY_KEY_SECRET'])
    const query = req.query || {}
    const page = (title, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem"><h1>${title}</h1><p>${text}</p></body></html>`
    if (!verifyPaymentLinkCallback(query, secret)) {
      return res.status(400).type('html').send(page('Payment not confirmed', 'This payment return could not be verified.'))
    }
    try {
      const paid = await fetchPaidPaymentLink(query.razorpay_payment_link_id, env)
      if (!paid?.paid || paid.paymentId !== String(query.razorpay_payment_id || '')) {
        return res.status(400).type('html').send(page('Payment not confirmed', 'Razorpay has not marked this payment as paid.'))
      }
      const result = await notifyWhatsAppPaymentSuccess(pool, paid, env)
      if (!result.ok) {
        return res.status(400).type('html').send(page('Payment not confirmed', 'This payment could not be matched to the WhatsApp chat.'))
      }
      return res.type('html').send(page('Payment successful', 'PBMP received the payment. A confirmation is sent on the same WhatsApp chat.'))
    } catch (error) {
      console.error('WhatsApp payment return failed', error?.message || error)
      return res.status(500).type('html').send(page('Payment not confirmed', 'The payment could not be confirmed just now.'))
    }
  })
}
