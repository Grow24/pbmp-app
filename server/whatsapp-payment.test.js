import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import {
  MIN_PAYMENT_PAISE,
  paymentAmountPaise,
  paymentLinkReply,
  paymentSuccessReply,
  readPaymentLinkPaidEvent,
  verifyPaymentLinkCallback,
  verifyRazorpayWebhook,
  wantsWhatsAppPayment,
} from './whatsapp-payment.js'

test('PAYMENT is the WhatsApp payment keyword', () => {
  assert.equal(wantsWhatsAppPayment('PAYMENT'), true)
  assert.equal(wantsWhatsAppPayment(' payment. '), true)
  assert.equal(wantsWhatsAppPayment('payment page'), false)
  assert.equal(wantsWhatsAppPayment('payment record'), false)
})

test('the test payment amount stays at least Rs 99', () => {
  assert.equal(MIN_PAYMENT_PAISE, 9900)
  assert.equal(paymentAmountPaise({}), 9900)
  assert.equal(paymentAmountPaise({ PBMP_PAYMENT_AMOUNT_PAISE: '100' }), 9900)
  assert.equal(paymentAmountPaise({ PBMP_PAYMENT_AMOUNT_PAISE: '19900' }), 19900)
  assert.match(paymentLinkReply('https://rzp.io/i/example'), /https:\/\/rzp\.io\/i\/example/)
  assert.match(paymentSuccessReply({ amountPaise: 9900, paymentId: 'pay_123' }), /Payment successful/)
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
