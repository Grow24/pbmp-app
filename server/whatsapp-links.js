/** Public PBMP pages and stored-record replies. URLs come from known routes, not from the model. */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  getProject,
  getStoredProduct,
  listPayments,
  listPlaces,
  listProjects,
  normalizeTicketId,
  projectJson,
  readPlace,
  readStoredImage,
  searchStoredProducts,
} from './mcp-records.js'
import { dashboardPreviewPng } from './whatsapp-chart.js'
import { readStoredPin } from './whatsapp-location.js'

export const PUBLIC_HOST = 'https://www.pbmp.grow24.ai'

const PROJECT_SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/
const PRODUCT_ID = /^[A-Za-z0-9-]{1,32}$/
const UNIT_ID = /^[A-Za-z]-\d{1,6}$/
const IMAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'stored-images')

export function helpPageUrl() {
  return `${PUBLIC_HOST}/help`
}

export function dashboardPageUrl() {
  return `${PUBLIC_HOST}/`
}

export function checkoutPageUrl() {
  return 'https://payment.grow24.ai'
}

export function projectPageUrl(slug) {
  const id = String(slug || '').trim()
  return PROJECT_SLUG.test(id) ? `${PUBLIC_HOST}/projects/${id}` : ''
}

export function productPageUrl(productId) {
  const id = String(productId || '').trim()
  return PRODUCT_ID.test(id) ? `${PUBLIC_HOST}/products/${id}` : ''
}

export function paymentPageUrl(unitId) {
  const id = String(unitId || '').trim().toUpperCase()
  return UNIT_ID.test(id) ? `${PUBLIC_HOST}/payments/${id}` : ''
}

export function storedImagePath(fileName) {
  const name = path.basename(String(fileName || '').trim())
  if (!name || name !== String(fileName || '').trim()) return ''
  if (!/^[A-Za-z0-9._-]{1,180}$/.test(name)) return ''
  return path.join(IMAGE_DIR, name)
}

function cta(label, body, display, url) {
  if (!url || !display || display.length > 20) return null
  return {
    label,
    interactive: {
      type: 'cta_url',
      body: { text: body },
      action: {
        name: 'cta_url',
        parameters: { display_text: display, url },
      },
    },
  }
}

function clean(text) {
  return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function productQuery(value) {
  const match = value.match(/^(?:product search|search products|find product|open product|product page)(?:\s+(.+))?$/)
  return match ? String(match[1] || '').trim() : null
}

function projectQuery(value) {
  const match = value.match(/^(?:open project|project page)(?:\s+(.+))?$/)
  return match ? String(match[1] || '').trim() : null
}

function paymentQuery(value) {
  const match = value.match(/^(?:payment record)(?:\s+(.+))?$/)
  return match ? String(match[1] || '').trim().toUpperCase() : null
}

function wantsCheckoutPage(value) {
  return ['payment page', 'open payment'].includes(value)
}

function placeRequest(value) {
  if (['society office', 'where is the society', 'office location', 'society location'].includes(value)) {
    return { kind: 'office', id: 'office' }
  }
  if (['store finder', 'nearest store', 'find store', 'store location', 'where is the store'].includes(value)) {
    return { kind: 'store', id: '' }
  }
  const ticket = value.match(/\b(t-?\d{1,8})\b/)
  if (ticket && /(where|location|pin|map)/.test(value)) {
    return { kind: 'ticket', id: normalizeTicketId(ticket[1]) }
  }
  if (['ticket location', 'ticket pin', 'where is the ticket'].includes(value)) {
    return { kind: 'ticket', id: '' }
  }
  return null
}

function unavailableFlow(value) {
  if (['delivery slot', 'delivery slots', 'delivery window', 'delivery windows'].includes(value)) return 'delivery'
  if (['checkout', 'pay now', 'payment link'].includes(value)) return 'checkout'
  if (['booking', 'book a slot', 'book slot'].includes(value)) return 'booking'
  return ''
}

function liveImageKind(value) {
  if (['product photo', 'live product photo'].includes(value)) return 'product'
  if (['receipt', 'live receipt'].includes(value)) return 'receipt'
  return ''
}

function wantsHelp(value) {
  return ['help', 'help page', 'open help', 'help link'].includes(value)
}

function wantsDashboard(value) {
  return [
    'dashboard',
    'open dashboard',
    'dashboard page',
    'dashboard manager',
    'open dashboard manager',
    'workbench',
    'open workbench',
  ].includes(value)
}

function wantsPageIndex(value) {
  return ['page', 'pages', 'open page', 'open pages', 'stored pages'].includes(value)
}

export function wantsStoredRecord(text) {
  const value = clean(text)
  return Boolean(
    wantsHelp(value)
    || wantsDashboard(value)
    || wantsCheckoutPage(value)
    || wantsPageIndex(value)
    || productQuery(value) !== null
    || projectQuery(value) !== null
    || paymentQuery(value) !== null
    || placeRequest(value)
    || unavailableFlow(value)
    || liveImageKind(value),
  )
}

async function storedPageRows() {
  const rows = [
    { id: 'page_help', title: 'Help page', description: 'PBMP help' },
    { id: 'page_dashboard', title: 'Dashboard', description: 'PBMP workbench' },
    { id: 'page_checkout', title: 'Checkout', description: 'PBMP subscription checkout' },
  ]
  const listed = await listProjects(20, 0)
  for (const project of listed.projects || []) {
    const id = String(project.project_id || '').trim()
    if (!PROJECT_SLUG.test(id)) continue
    rows.push({
      id: `page_project:${id}`,
      title: String(project.name || id).slice(0, 24),
      description: 'Stored project page',
    })
  }
  for (const productId of await searchStoredProducts('')) {
    if (!PRODUCT_ID.test(productId)) continue
    rows.push({
      id: `product:${productId}`,
      title: productId.slice(0, 24),
      description: 'Stored product page',
    })
  }
  const payments = await listPayments('local', '')
  const units = [...new Set((payments.payments || []).map((row) => String(row.unit_id || '').toUpperCase()).filter((id) => UNIT_ID.test(id)))]
  for (const unit of units) {
    rows.push({
      id: `page_payment:${unit}`,
      title: `Payment ${unit}`.slice(0, 24),
      description: 'Stored payment record',
    })
  }
  return rows.slice(0, 10)
}

function placeReply(place, missing) {
  if (!place) return { text: missing }
  const pin = readStoredPin(place)
  const where = [place.name, place.address].filter(Boolean).join(', ')
  if (!pin) {
    return {
      text: where
        ? `${where}. No map coordinates are stored for this place.`
        : 'No map coordinates are stored for this place.',
    }
  }
  return {
    text: `Stored map pin for ${where || place.place_id}.`,
    pin,
  }
}

async function ticketPlace(ticketId) {
  if (ticketId) return readPlace('local', ticketId)
  const tickets = await listPlaces('local', 'ticket')
  return tickets.length === 1 ? tickets[0] : null
}

export async function storedRecordReply(text) {
  const value = clean(text)
  if (!wantsStoredRecord(value)) return null

  if (wantsHelp(value)) {
    return {
      text: 'PBMP help is the stored workbench help page.',
      cta: cta('Open help page', 'Open the PBMP help page.', 'Open help', helpPageUrl()),
    }
  }

  if (wantsDashboard(value)) {
    return {
      text: 'PBMP dashboard preview. This image is not clickable. Open the dashboard to control the left slider and canvas on the real PBMP workbench page.',
      caption: 'PBMP dashboard preview. Sidebar and canvas show here as a preview only. Open the dashboard for real control.',
      imageBytes: dashboardPreviewPng(),
      imageMime: 'image/png',
      imageName: 'dashboard-preview.png',
      cta: cta('Open dashboard', 'Open the PBMP workbench dashboard.', 'Open dashboard', dashboardPageUrl()),
    }
  }

  if (wantsPageIndex(value)) {
    const rows = await storedPageRows()
    if (!rows.length) return { text: 'No stored page is saved.' }
    return {
      text: 'Stored PBMP pages.',
      list: {
        label: 'Stored PBMP pages',
        interactive: {
          type: 'list',
          body: { text: 'Choose a stored PBMP page.' },
          action: {
            button: 'View pages',
            sections: [{ title: 'Pages', rows }],
          },
        },
      },
    }
  }

  const imageKind = liveImageKind(value)
  if (imageKind) {
    const refId = imageKind === 'product' ? 'PBMP-CORE' : 'A-101'
    const stored = await readStoredImage(imageKind, refId)
    const filePath = stored ? storedImagePath(stored.file_name) : ''
    if (!stored || !filePath) {
      return {
        text: imageKind === 'product'
          ? 'No live product photo is stored for PBMP-CORE.'
          : 'No live receipt image is stored for unit A-101.',
      }
    }
    return {
      text: stored.caption || (imageKind === 'product'
        ? 'Stored product photo for PBMP-CORE.'
        : 'Stored receipt image for unit A-101.'),
      imagePath: filePath,
      caption: stored.caption || '',
    }
  }

  const place = placeRequest(value)
  if (place?.kind === 'office') {
    return placeReply(await readPlace('local', 'office'), 'No society office is stored.')
  }
  if (place?.kind === 'store') {
    const stores = await listPlaces('local', 'store')
    if (!stores.length) return { text: 'No store is stored, so PBMP cannot send a store pin.' }
    if (stores.length > 1) {
      return { text: `Stored stores: ${stores.map((row) => row.name || row.place_id).join(', ')}. Name one store to ask for its pin.` }
    }
    return placeReply(stores[0], 'No store is stored, so PBMP cannot send a store pin.')
  }
  if (place?.kind === 'ticket') {
    const found = await ticketPlace(place.id)
    if (!found && !place.id) return { text: 'Name the stored ticket id to ask for its location.' }
    return placeReply(found, place.id ? `No stored location is saved for ticket ${place.id}.` : 'No stored ticket location is saved.')
  }

  const flow = unavailableFlow(value)
  if (flow === 'delivery') return { text: 'PBMP has no stored delivery slots.' }
  if (flow === 'booking') return { text: 'PBMP has no stored booking slots.' }
  if (flow === 'checkout' || wantsCheckoutPage(value)) {
    return {
      text: 'PBMP payment page is the subscription checkout. A successful checkout can move real money. This is not the stored society payment record.',
      cta: cta('Open PBMP checkout', 'Open the PBMP subscription checkout.', 'Open checkout', checkoutPageUrl()),
    }
  }

  const payUnit = paymentQuery(value)
  if (payUnit !== null) {
    const payments = await listPayments('local', payUnit)
    const units = [...new Set((payments.payments || []).map((row) => String(row.unit_id || '').toUpperCase()).filter((id) => UNIT_ID.test(id)))]
    if (payUnit && !UNIT_ID.test(payUnit)) return { text: 'That payment unit id is not a stored unit id.' }
    if (payUnit && !units.includes(payUnit)) return { text: `No stored payment is saved for unit ${payUnit}.` }
    if (!payUnit && units.length !== 1) {
      return { text: units.length ? `Stored payment units: ${units.join(', ')}. Name one unit.` : 'No stored payment is saved.' }
    }
    const unit = payUnit || units[0]
    const url = paymentPageUrl(unit)
    return {
      text: `Stored payment record for unit ${unit}. This is not a live receipt and not a checkout.`,
      cta: cta('Open stored payment record', `Stored payment record for unit ${unit}.`, 'Open payment', url),
    }
  }

  const projectId = projectQuery(value)
  if (projectId !== null) {
    if (projectId) {
      const project = await getProject(projectId)
      if (!project) return { text: `No stored project is saved for ${projectId}.` }
      const view = projectJson(project)
      const url = projectPageUrl(view.project_id)
      return {
        text: `Stored project ${view.name}. Status ${view.status}. Data as of ${view.data_as_of}.`,
        cta: cta('Open stored project page', 'Stored project page.', 'Open project', url),
      }
    }
    const listed = await listProjects(20, 0)
    const projects = listed.projects || []
    if (projects.length === 1) {
      const url = projectPageUrl(projects[0].project_id)
      return {
        text: `Stored project ${projects[0].name}.`,
        cta: cta('Open stored project page', 'Stored project page.', 'Open project', url),
      }
    }
    if (!projects.length) return { text: 'No stored project is saved.' }
    return {
      text: 'Stored projects.',
      list: {
        label: 'Stored project pages',
        interactive: {
          type: 'list',
          body: { text: 'Choose a stored project page.' },
          action: {
            button: 'View projects',
            sections: [{
              title: 'Projects',
              rows: projects.slice(0, 10).map((project) => ({
                id: `page_project:${project.project_id}`,
                title: String(project.name || project.project_id).slice(0, 24),
                description: String(project.status || project.project_id).slice(0, 72),
              })),
            }],
          },
        },
      },
    }
  }

  const query = productQuery(value)
  if (query !== null) {
    const products = await searchStoredProducts(query)
    if (!products.length) return { text: query ? `No stored product matched ${query}.` : 'No stored product is saved.' }
    if (products.length > 1) {
      return {
        text: 'Stored products.',
        list: {
          label: 'Stored product pages',
          interactive: {
            type: 'list',
            body: { text: 'Choose a stored product.' },
            action: {
              button: 'View products',
              sections: [{
                title: 'Products',
                rows: products.slice(0, 10).map((id) => ({
                  id: `product:${id}`,
                  title: id.slice(0, 24),
                  description: 'Stored product',
                })),
              }],
            },
          },
        },
      }
    }
    const product = await getStoredProduct(products[0])
    const url = productPageUrl(product.product_id)
    const lines = product.rows.slice(0, 4).map((row) => (
      `${row.kind} ${row.geography} ${row.period_start} to ${row.period_end}: revenue ${row.revenue} ${row.currency}, units ${row.units}, data as of ${row.data_as_of}`
    ))
    return {
      text: [`Stored product ${product.product_id}.`, product.note, ...lines].join('\n'),
      cta: cta('Open stored product page', 'Stored product page.', 'Open product', url),
    }
  }

  return null
}
