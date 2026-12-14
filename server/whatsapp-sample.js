/** Labeled demo images for the WhatsApp image trial. These are not live photos or receipts. */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sampleProductPng, sampleReceiptPng } from './whatsapp-chart.js'

const SAMPLE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-images')
const INVOICE_RECEIPT = 'invoice-home-receipt.jpg'

export function sampleImageKind(text) {
  const value = String(text || '').trim().toLowerCase()
  if (value === 'sample receipt') return 'receipt'
  if (['sample invoice receipt', 'sample receipt photo'].includes(value)) return 'invoice-receipt'
  if (['sample image', 'sample photo'].includes(value)) return 'product'
  return ''
}

export function sampleImageCaption(kind) {
  if (kind === 'receipt') {
    return 'Sample receipt for stored demo payment A-101, amount 2500 INR, paid on 2026-09-05. This is not a live receipt.'
  }
  if (kind === 'invoice-receipt') {
    return 'Sample receipt image for the WhatsApp trial. This is the shared sample receipt. It is not a live receipt and not the stored A-101 payment.'
  }
  if (kind === 'product') {
    return 'Sample product image for stored demo product PBMP-CORE. This is not a live product photo.'
  }
  return ''
}

export function sampleImageAsset(kind) {
  if (kind === 'product') {
    return { bytes: sampleProductPng(), mime: 'image/png', filename: 'sample-product.png' }
  }
  if (kind === 'receipt') {
    return { bytes: sampleReceiptPng(), mime: 'image/png', filename: 'sample-receipt.png' }
  }
  if (kind === 'invoice-receipt') {
    const filePath = path.join(SAMPLE_DIR, INVOICE_RECEIPT)
    if (!fs.existsSync(filePath)) return null
    return { bytes: fs.readFileSync(filePath), mime: 'image/jpeg', filename: INVOICE_RECEIPT }
  }
  return null
}
