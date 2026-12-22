import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import {
  MIN_PAYMENT_PAISE,
  checkoutSuccessReply,
  fetchCheckoutReceipt,
  paymentAmountPaise,
  paymentCheckoutButton,
  paymentCheckoutReply,
  paymentSuccessReply,
  readCheckoutNotify,
  readPaymentLinkPaidEvent,
  verifyPaymentLinkCallback,
  verifyRazorpayWebhook,
  wantsWhatsAppPayment,
  whatsappCheckoutUrl,
} from './whatsapp-payment.js'

test('PAYMENT is the WhatsApp payment keyword', () => {
  assert.equal(wantsWhatsAppPayment('PAYMENT'), true)
  assert.equal(wantsWhatsAppPayment(' payment. '), true)
  assert.equal(wantsWhatsAppPayment('payment page'), false)
  assert.equal(wantsWhatsAppPayment('payment record'), false)
})

test('PAYMENT opens the PBMP checkout and the receipt names the amount and payer', () => {
  assert.equal(MIN_PAYMENT_PAISE, 9900)
  assert.equal(paymentAmountPaise({}), 9900)
  const ref = 'ab'.repeat(16)
  const url = whatsappCheckoutUrl(ref)
  assert.equal(url, `https://payment.grow24.ai/?wa=${ref}`)
  assert.equal(paymentCheckoutReply(), 'Open the PBMP checkout and complete the payment:')
  assert.equal(paymentCheckoutReply().includes('https://'), false)
  const button = paymentCheckoutButton(url)
  assert.equal(button.interactive.body.text, 'Open the PBMP checkout and complete the payment:')
  assert.equal(button.interactive.action.parameters.url, url)
  assert.equal(button.interactive.action.parameters.display_text, 'Open payment')
  assert.equal(
    checkoutSuccessReply({
      amountPaise: 9900,
      payerName: 'Sandeep seth',
      paidTo: 'PBMP',
      organization: 'Data science technologies',
      paymentId: 'pay_UF3nx4ypGA0Xrq',
    }),
    [
      'Payment successful.',
      'Amount paid: Rs 99.00.',
      'Paid by: Sandeep seth.',
      'Paid to: PBMP.',
      'Organisation: Data science technologies.',
      'Payment id: pay_UF3nx4ypGA0Xrq.',
    ].join('\n'),
  )
  assert.match(paymentSuccessReply({ amountPaise: 9900, paymentId: 'pay_123' }), /Payment successful/)
})

test('a checkout notice is accepted only with a payment id and checkout reference', () => {
  const ref = 'cd'.repeat(16)
  assert.deepEqual(readCheckoutNotify({ paymentId: 'pay_whatsapp01', whatsappRef: ref }), {
    paymentId: 'pay_whatsapp01',
    whatsappRef: ref,
  })
  assert.equal(readCheckoutNotify({ paymentId: 'pay_whatsapp01', whatsappRef: 'short' }), null)
})

test('the checkout receipt is read back from payment.grow24.ai', async () => {
  const ref = 'ef'.repeat(16)
  const receipt = await fetchCheckoutReceipt('pay_whatsapp01', ref, async (url) => {
    assert.equal(url, `https://payment.grow24.ai/api/whatsapp-receipts/pay_whatsapp01?ref=${ref}`)
    return {
      ok: true,
      json: async () => ({
        status: 'captured',
        paymentId: 'pay_whatsapp01',
        whatsappRef: ref,
        amountPaise: 9900,
        payerName: 'Neha Shah',
        organization: 'WhatsApp Co',
        paidTo: 'PBMP',
      }),
    }
  })
  assert.equal(receipt.amountPaise, 9900)
  assert.equal(receipt.payerName, 'Neha Shah')
  assert.equal(receipt.paidTo, 'PBMP')
})

test('payment link callback and webhook signatures are checked', () => {
  const secret = 'test-secret'
  const query = {
    razorpay_payment_id: 'pay_123',
    razorpay_payment_link_id: 'plink_123',
    razorpay_payment_link_reference_id: 'pbmp1',
    razorpay_payment_link_status: 'paid',
  }
  query.razorpay_signature = createHmac('sha256', secret)
    .update('plink_123|pbmp1|paid|pay_123')
    .digest('hex')
  assert.equal(verifyPaymentLinkCallback(query, secret), true)
  assert.equal(verifyPaymentLinkCallback({ ...query, razorpay_signature: 'nope' }, secret), false)

  const raw = Buffer.from('{"event":"payment_link.paid"}')
  const signature = createHmac('sha256', secret).update(raw).digest('hex')
  assert.equal(verifyRazorpayWebhook(raw, signature, secret), true)
  assert.equal(verifyRazorpayWebhook(raw, 'bad', secret), false)
})

test('a paid payment link webhook names the payment', () => {
  const paid = readPaymentLinkPaidEvent({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_123', reference_id: 'pbmp1', status: 'paid', amount: 9900 } },
      payment: { entity: { id: 'pay_123', status: 'captured', amount: 9900 } },
    },
  })
  assert.equal(paid.linkId, 'plink_123')
  assert.equal(paid.paymentId, 'pay_123')
  assert.equal(paid.paid, true)
  assert.equal(readPaymentLinkPaidEvent({ event: 'payment.failed' }), null)
})
