/** Labeled demo images for the WhatsApp image trial. These are not live photos or receipts. */

export function sampleImageKind(text) {
  const value = String(text || '').trim().toLowerCase()
  if (['receipt', 'sample receipt'].includes(value)) return 'receipt'
  if (['sample image', 'product photo', 'sample photo'].includes(value)) return 'product'
  return ''
}

export function sampleImageCaption(kind) {
  if (kind === 'receipt') {
    return 'Sample receipt for stored demo payment A-101, amount 2500 INR, paid on 2026-09-05. This is not a live receipt.'
  }
  if (kind === 'product') {
    return 'Sample product image for stored demo product PBMP-CORE. This is not a live product photo.'
  }
  return ''
}
