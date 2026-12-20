/** Labeled demo images for the WhatsApp image trial. These are not live photos or receipts. */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sampleProductPng, sampleReceiptPng } from './whatsapp-chart.js'

const SAMPLE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-images')
const VIDEO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-videos')
const PDF_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-pdfs')
const INVOICE_RECEIPT = 'invoice-home-receipt.jpg'
const WHATSAPP_VIDEO_MAX_BYTES = 16 * 1024 * 1024
const WHATSAPP_IMAGE_MAX_BYTES = 5 * 1024 * 1024
const WHATSAPP_DOCUMENT_MAX_BYTES = 100 * 1024 * 1024
const SAMPLE_VIDEOS = {
  video1: { filename: 'video1.mp4', caption: 'Video 1: concept-video.mp4' },
  video2: { filename: 'video2.mp4', caption: 'Video 2: WhatsApp Video 2026-02-05 at 12.42.46 PM.mp4' },
  video3: { filename: 'video3.mp4', caption: 'Video 3: WhatsApp Video 2026-02-17 at 3.25.00 PM.mp4' },
}
const SAMPLE_STORED_IMAGES = {
  image1: { filename: 'image1.png', caption: 'Image 1: image1.png' },
  image2: { filename: 'image2.png', caption: 'Image 2: image2.png' },
  image3: { filename: 'image3.png', caption: 'Image 3: image3.png' },
}
const SAMPLE_STORED_PDFS = {
  pdf1: { filename: 'pdf1.pdf', caption: 'PDF 1: pdf1.pdf' },
  pdf2: { filename: 'pdf2.pdf', caption: 'PDF 2: pdf2.pdf' },
  pdf3: { filename: 'pdf3.pdf', caption: 'PDF 3: pdf3.pdf' },
}

function storedPhrase(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[!?.,…]+$/u, '')
    .replace(/\s+/g, '')
}

function imageMime(bytes) {
  if (bytes?.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (bytes?.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  return ''
}

function uploadImageName(filename, mime) {
  if (mime === 'image/jpeg') return filename.replace(/\.png$/i, '.jpg')
  return filename
}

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

export function sampleVideoKind(text) {
  const value = storedPhrase(text)
  if (value === 'video1') return 'video1'
  if (value === 'video2') return 'video2'
  if (value === 'video3') return 'video3'
  return ''
}

export function sampleStoredImageKind(text) {
  const value = storedPhrase(text)
  if (value === 'image1') return 'image1'
  if (value === 'image2') return 'image2'
  if (value === 'image3') return 'image3'
  return ''
}

export function sampleStoredPdfKind(text) {
  const value = storedPhrase(text)
  if (value === 'pdf1') return 'pdf1'
  if (value === 'pdf2') return 'pdf2'
  if (value === 'pdf3') return 'pdf3'
  return ''
}

export function sampleStoredPdfCaption(kind) {
  return SAMPLE_STORED_PDFS[kind]?.caption || ''
}

export function sampleStoredPdfAsset(kind) {
  const item = SAMPLE_STORED_PDFS[kind]
  if (!item) return null
  const filePath = path.join(PDF_DIR, item.filename)
  if (!fs.existsSync(filePath)) return null
  const bytes = fs.readFileSync(filePath)
  if (!bytes.length || bytes.length > WHATSAPP_DOCUMENT_MAX_BYTES) return null
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return null
  return { bytes, mime: 'application/pdf', filename: item.filename, caption: item.caption }
}

export function sampleStoredImageCaption(kind) {
  return SAMPLE_STORED_IMAGES[kind]?.caption || ''
}

export function sampleStoredImageAsset(kind) {
  const item = SAMPLE_STORED_IMAGES[kind]
  if (!item) return null
  const filePath = path.join(SAMPLE_DIR, item.filename)
  if (!fs.existsSync(filePath)) return null
  const bytes = fs.readFileSync(filePath)
  const mime = imageMime(bytes)
  if (!mime || !bytes.length || bytes.length > WHATSAPP_IMAGE_MAX_BYTES) return null
  return {
    bytes,
    mime,
    filename: uploadImageName(item.filename, mime),
    caption: item.caption,
  }
}

export function sampleVideoCaption(kind) {
  return SAMPLE_VIDEOS[kind]?.caption || ''
}

export function sampleVideoAsset(kind) {
  const item = SAMPLE_VIDEOS[kind]
  if (!item) return null
  const filePath = path.join(VIDEO_DIR, item.filename)
  if (!fs.existsSync(filePath)) return null
  const bytes = fs.readFileSync(filePath)
  if (!bytes.length || bytes.length > WHATSAPP_VIDEO_MAX_BYTES) return null
  return { bytes, mime: 'video/mp4', filename: item.filename, caption: item.caption }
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
