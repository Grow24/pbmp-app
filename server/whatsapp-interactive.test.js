import assert from 'node:assert/strict'
import test from 'node:test'
import { followUpMessages, menuMessages, phraseForChoice, wantsMenu } from './whatsapp-interactive.js'
import { chartUrl, projectChartPng } from './whatsapp-chart.js'
import { readWhatsAppTexts } from './whatsapp-channel.js'
import {
  locationMessage,
  locationRequestMessage,
  readSharedLocation,
  wantsLocationRequest,
  wantsStoredLocation,
} from './whatsapp-location.js'
import { cardChartPng, figureChartPng, sampleProductPng, sampleReceiptPng } from './whatsapp-chart.js'
import { sampleImageAsset } from './whatsapp-sample.js'
import { sampleImageCaption, sampleImageKind, sampleStoredImageAsset, sampleStoredImageCaption, sampleStoredImageKind, sampleStoredPdfAsset, sampleStoredPdfCaption, sampleStoredPdfKind, sampleVideoAsset, sampleVideoCaption, sampleVideoKind } from './whatsapp-sample.js'
import { readStoredPin } from './whatsapp-location.js'
import {
  checkoutPageUrl,
  dashboardPageUrl,
  helpPageUrl,
  paymentPageUrl,
  productPageUrl,
  projectPageUrl,
  storedRecordReply,
  wantsStoredRecord,
} from './whatsapp-links.js'
import { ensureBusinessRecords } from './mcp-records.js'
import { choiceFromFlowReply, configuredFlowId, flowMessage, wantsFlow } from './whatsapp-flow.js'
import { readFileSync } from 'node:fs'

test('menu words open the stored question menu', () => {
  assert.equal(wantsMenu('Hello'), true)
  assert.equal(wantsMenu('Hello.'), true)
  assert.equal(wantsMenu('Hi!'), true)
  assert.equal(wantsMenu('help'), false)
  assert.equal(wantsMenu('list projects'), false)
})

test('a tapped button id maps to the stored question, not to invented text', () => {
  assert.equal(phraseForChoice('bye_laws'), 'what are the bye-laws')
  assert.equal(phraseForChoice('unknown'), '')
})

test('menu payloads stay within WhatsApp button and list limits', () => {
  const [buttons, list, link] = menuMessages()
  assert.equal(buttons.interactive.type, 'button')
  assert.equal(buttons.interactive.action.buttons.length, 3)
  for (const button of buttons.interactive.action.buttons) {
    assert.ok(button.reply.title.length <= 20)
    assert.ok(phraseForChoice(button.reply.id))
  }
  assert.equal(list.interactive.type, 'list')
  assert.ok(list.interactive.action.sections[0].rows.length <= 10)
  for (const row of list.interactive.action.sections[0].rows) {
    assert.ok(row.title.length <= 24)
    assert.ok(row.id === 'share_location' || phraseForChoice(row.id))
  }
  assert.equal(link.interactive.type, 'cta_url')
  assert.equal(link.interactive.action.parameters.url, 'https://pbmp.grow24.ai')
  assert.ok(link.interactive.action.parameters.display_text.length <= 20)
})

test('a button reply keeps the choice id', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.btn',
            type: 'interactive',
            interactive: { button_reply: { id: 'penalty', title: 'Penalty' } },
          }],
        },
      }],
    }],
  })
  assert.equal(items[0].choice, 'penalty')
  assert.equal(items[0].text, 'Penalty')
})

test('a stored project choice maps to the matching stored question', () => {
  assert.equal(phraseForChoice('project_risks:alpha'), 'show risks for project alpha')
  assert.equal(phraseForChoice('rule:BL-1'), 'validate rule BL-1')
  assert.equal(phraseForChoice('project_status:../etc'), '')
})

test('follow-ups use stored project, rule, and figure fields', () => {
  const projects = followUpMessages('list_projects', JSON.stringify({
    projects: [{ project_id: 'alpha', name: 'Project Alpha', status: 'active' }],
  }), 'list projects')
  assert.equal(projects[0].interactive.type, 'list')
  assert.equal(projects[0].interactive.action.sections[0].rows[0].id, 'project_status:alpha')
  assert.equal(projects[1].interactive.type, 'cta_url')
  assert.equal(projects[1].interactive.action.parameters.url, 'https://www.pbmp.grow24.ai/projects/alpha')

  const status = followUpMessages('evaluate_project_status', JSON.stringify({
    status: 'Green',
    actual_cost: 7240000,
    budget: 10000000,
  }), 'what is the status of project alpha')
  assert.equal(status[0].image.budget, 10000000)
  assert.equal(status[0].image.actual, 7240000)
  assert.equal(status[1].interactive.type, 'button')
  assert.deepEqual(status[1].interactive.action.buttons.map((button) => button.reply.title), ['Actuals', 'Risks', 'Benefits'])
  assert.equal(status[2].carousel.cards.length, 3)
  assert.equal(status[3].interactive.action.parameters.url, 'https://www.pbmp.grow24.ai/projects/alpha')
  for (const button of status[1].interactive.action.buttons) {
    assert.ok(button.reply.title.length <= 20)
    assert.ok(phraseForChoice(button.reply.id))
  }

  const rules = followUpMessages('retrieve_bye_law', JSON.stringify({
    rules: [
      { rule_id: 'BL-1', kind: 'rights', title: 'Inspect the minute book' },
      { rule_id: 'BL-2', kind: 'obligations', title: 'Keep the maintenance account current' },
    ],
  }), 'what are the bye-laws')
  assert.equal(rules[0].interactive.action.sections[0].rows[0].id, 'rule:BL-1')
  assert.ok(rules[0].interactive.action.sections[0].rows[1].title.length <= 24)

  const risks = followUpMessages('get_project_risks', JSON.stringify({
    project_id: 'alpha',
    risks: [
      { title: 'Vendor delay', severity: 'high', status: 'open' },
      { title: 'Scope creep', severity: 'medium', status: 'open' },
    ],
  }), 'show risks for project alpha')
  assert.equal(risks.some((item) => item.carousel?.cards.length === 2), true)
})

test('carousel images use the host that serves the chart route', () => {
  assert.equal(
    chartUrl('chart-id'),
    'https://www.pbmp.grow24.ai/api/channels/whatsapp/charts/chart-id',
  )
})

test('a shared location keeps only usable coordinates', () => {
  assert.deepEqual(
    readSharedLocation({ latitude: '28.4595', longitude: '77.0266', name: 'Desk', address: 'Shared address' }),
    { latitude: 28.4595, longitude: 77.0266, name: 'Desk', address: 'Shared address' },
  )
  assert.equal(readSharedLocation({ latitude: 120, longitude: 77 }), null)
  assert.equal(readSharedLocation({}), null)
  const pin = locationMessage({ latitude: 28.4595, longitude: 77.0266, name: '', address: '' })
  assert.equal(pin.type, 'location')
  assert.equal(pin.location.latitude, 28.4595)
  assert.equal(pin.location.name, 'Shared location')
  assert.equal(pin.location.address, undefined)
  assert.equal(locationRequestMessage().interactive.type, 'location_request_message')
  assert.equal(wantsLocationRequest('share_location', ''), true)
  assert.equal(wantsStoredLocation('show my location'), true)
})

test('a location message keeps the shared coordinates', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.loc',
            type: 'location',
            location: { latitude: 28.4595, longitude: 77.0266, name: 'Desk' },
          }],
        },
      }],
    }],
  })
  assert.equal(items[0].kind, 'location')
  assert.equal(items[0].location.latitude, 28.4595)
  assert.equal(items[0].location.longitude, 77.0266)
  assert.equal(items[0].text, 'Shared location')
})

test('a card image can be drawn for a long stored title', () => {
  const png = cardChartPng('Steering pack not approved', 'medium, open')
  assert.equal(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
})

test('a stored ticket offers cancel and escalate from its own id', () => {
  const replies = followUpMessages('retrieve_ticket_status', JSON.stringify({
    tickets: [{ ticket_id: 'T-1001', title: 'Lift lobby light', status: 'open' }],
  }), 'Show ticket T-1001')
  assert.equal(replies[0].interactive.type, 'button')
  assert.deepEqual(replies[0].interactive.action.buttons.map((button) => button.reply.id), [
    'ticket_escalate:T-1001',
    'ticket_cancel:T-1001',
  ])
  assert.equal(phraseForChoice('ticket_cancel:T-1001'), 'cancel ticket T-1001')
  assert.equal(phraseForChoice('ticket_escalate:T-1001'), 'escalate ticket T-1001')
  assert.equal(phraseForChoice('ticket_cancel:../etc'), '')
  const cancelled = followUpMessages('cancel_ticket', JSON.stringify({
    tickets: [{ ticket_id: 'T-1001', title: 'Lift lobby light', status: 'cancelled' }],
  }), 'cancel ticket T-1001')
  assert.deepEqual(cancelled[0].interactive.action.buttons.map((button) => button.reply.title), ['Status'])
})

test('a Flow is built only from a configured published id', () => {
  assert.equal(configuredFlowId({}), '')
  assert.equal(flowMessage(''), null)
  assert.equal(wantsFlow('form'), true)
  assert.equal(wantsFlow('list projects'), false)
  const flow = flowMessage('1234567890')
  assert.equal(flow.interactive.type, 'flow')
  assert.equal(flow.interactive.action.parameters.flow_id, '1234567890')
  assert.equal(flow.interactive.action.parameters.flow_message_version, '3')
  assert.ok(flow.interactive.action.parameters.flow_cta.length <= 20)
  assert.equal(choiceFromFlowReply('{"choice":"bye_laws","flow_token":"pbmp-stored-question"}'), 'bye_laws')
  assert.equal(choiceFromFlowReply('not-json'), '')
  const definition = JSON.parse(readFileSync(new URL('./whatsapp-flow.json', import.meta.url), 'utf8'))
  assert.equal(definition.screens[0].id, 'QUESTION')
  for (const option of definition.screens[0].layout.children[0]['data-source']) {
    assert.ok(phraseForChoice(option.id))
  }
})

test('a Flow reply keeps the selected stored question', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.flow',
            type: 'interactive',
            interactive: {
              type: 'nfm_reply',
              nfm_reply: {
                name: 'flow',
                body: 'Sent',
                response_json: '{"choice":"penalty","flow_token":"pbmp-stored-question"}',
              },
            },
          }],
        },
      }],
    }],
  })
  assert.equal(items[0].choice, 'penalty')
  assert.equal(phraseForChoice(items[0].choice), 'calculate the penalty')
})

test('stored benefits, sales, and dues produce charts from their own figures', () => {
  const benefits = followUpMessages('get_project_benefits', JSON.stringify({
    project_id: 'alpha',
    benefits: [{ title: 'Expected benefit', amount: 18.4, currency: 'INR_CR' }],
  }), 'show benefits for project alpha')
  assert.equal(benefits[0].image.bars[0].value, 18.4)
  assert.equal(benefits[0].image.caption.includes('18.4'), true)
  assert.equal(benefits.some((item) => item.interactive?.type === 'button'), true)

  const sales = followUpMessages('retrieve_sales', JSON.stringify({
    rows: [{
      product_id: 'PBMP-CORE',
      geography: 'IN',
      period_start: '2026-01-01',
      period_end: '2026-03-31',
      currency: 'INR',
      revenue: 4200000,
    }],
  }), 'show sales for product PBMP-CORE geography IN from 2026-01-01 to 2026-03-31')
  assert.equal(sales[0].image.bars[0].value, 4200000)
  assert.equal(sales[0].image.bars[0].label, '2026-01-01')
  assert.equal(sales.some((item) => item.interactive?.type === 'button'), true)
  assert.equal(sales.some((item) => item.interactive?.action?.parameters?.url === 'https://www.pbmp.grow24.ai/products/PBMP-CORE'), true)

  const dues = followUpMessages('retrieve_dues', JSON.stringify([
    { unit_id: 'A-101', period: '2026-10', amount: 2500, currency: 'INR', status: 'overdue' },
  ]), 'show dues for unit A-101')
  assert.equal(dues[0].image.bars[0].value, 2500)
  assert.equal(dues.some((item) => item.interactive?.type === 'button'), true)

  const penalty = followUpMessages('calculate_penalty', JSON.stringify({
    rows: [{ unit_id: 'A-101', period: '2026-10', amount: 2500, penalty: 50, currency: 'INR' }],
  }), 'calculate the penalty')
  assert.equal(penalty[0].image.bars[0].value, 50)

  const raised = followUpMessages('raise_ticket', JSON.stringify({
    ticket_id: 'T-1002',
    title: 'Lift lobby light',
    status: 'open',
  }), 'raise a ticket for the lift lobby light')
  assert.deepEqual(raised[0].interactive.action.buttons.map((button) => button.reply.id), [
    'ticket:T-1002',
    'ticket_escalate:T-1002',
    'ticket_cancel:T-1002',
  ])
  assert.equal(phraseForChoice('ticket:T-1002'), 'Show ticket T-1002')

  const png = figureChartPng({ title: 'DUES', bars: [{ label: '2026-10', value: 2500 }], currency: 'INR' })
  assert.equal(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
})

test('an image without a caption is kept so PBMP can answer it', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{ from: '919800000000', id: 'wamid.img', type: 'image', image: { id: 'media-1' } }],
        },
      }],
    }],
  })
  assert.equal(items[0].kind, 'image')
  assert.equal(items[0].unsupported, true)
  assert.equal(items[0].text, '')
})

test('an image caption is read as the question', () => {
  const items = readWhatsAppTexts({
    entry: [{
      changes: [{
        value: {
          messages: [{
            from: '919800000000',
            id: 'wamid.cap',
            type: 'image',
            image: { id: 'media-1', caption: 'list projects' },
          }],
        },
      }],
    }],
  })
  assert.equal(items[0].text, 'list projects')
  assert.equal(items[0].unsupported, undefined)
})

test('video1 video2 and video3 map to the stored WhatsApp sample clips', () => {
  assert.equal(sampleVideoKind('video1'), 'video1')
  assert.equal(sampleVideoKind('Video 2'), 'video2')
  assert.equal(sampleVideoKind('video3.'), 'video3')
  assert.equal(sampleVideoKind('video reply'), '')
  assert.equal(sampleVideoKind('sample video'), '')
  assert.match(sampleVideoCaption('video1'), /concept-video\.mp4/)
  assert.match(sampleVideoCaption('video2'), /2026-02-05/)
  assert.match(sampleVideoCaption('video3'), /2026-02-17/)
  for (const kind of ['video1', 'video2', 'video3']) {
    const asset = sampleVideoAsset(kind)
    assert.equal(asset.mime, 'video/mp4')
    assert.ok(asset.bytes.length > 1000)
    assert.ok(asset.bytes.length <= 16 * 1024 * 1024)
    assert.equal(asset.bytes.subarray(4, 8).toString(), 'ftyp')
  }
})

test('image1 image2 and image3 map to the stored WhatsApp sample images', () => {
  assert.equal(sampleStoredImageKind('image1'), 'image1')
  assert.equal(sampleStoredImageKind('Image 2'), 'image2')
  assert.equal(sampleStoredImageKind('image3.'), 'image3')
  assert.equal(sampleStoredImageKind('sample image'), '')
  assert.equal(sampleStoredImageKind('what is in this image?'), '')
  assert.equal(sampleStoredImageCaption('image1'), 'Image 1: image1.png')
  assert.equal(sampleStoredImageCaption('image2'), 'Image 2: image2.png')
  assert.equal(sampleStoredImageCaption('image3'), 'Image 3: image3.png')
  const first = sampleStoredImageAsset('image1')
  assert.equal(first.mime, 'image/png')
  assert.equal(first.filename, 'image1.png')
  assert.equal(first.bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
  for (const kind of ['image2', 'image3']) {
    const asset = sampleStoredImageAsset(kind)
    assert.equal(asset.mime, 'image/jpeg')
    assert.equal(asset.filename, `${kind}.jpg`)
    assert.equal(asset.bytes[0], 0xff)
    assert.equal(asset.bytes[1], 0xd8)
    assert.ok(asset.bytes.length > 1000)
    assert.ok(asset.bytes.length <= 5 * 1024 * 1024)
  }
  assert.ok(first.bytes.length > 1000)
  assert.ok(first.bytes.length <= 5 * 1024 * 1024)
})

test('pdf1 pdf2 and pdf3 map to the stored WhatsApp sample PDFs', () => {
  assert.equal(sampleStoredPdfKind('pdf1'), 'pdf1')
  assert.equal(sampleStoredPdfKind('PDF 2'), 'pdf2')
  assert.equal(sampleStoredPdfKind('pdf3.'), 'pdf3')
  assert.equal(sampleStoredPdfKind('image1'), '')
  assert.equal(sampleStoredPdfKind('what is in this pdf?'), '')
  assert.equal(sampleStoredPdfCaption('pdf1'), 'PDF 1: pdf1.pdf')
  assert.equal(sampleStoredPdfCaption('pdf2'), 'PDF 2: pdf2.pdf')
  assert.equal(sampleStoredPdfCaption('pdf3'), 'PDF 3: pdf3.pdf')
  const bodies = []
  for (const kind of ['pdf1', 'pdf2', 'pdf3']) {
    const asset = sampleStoredPdfAsset(kind)
    assert.equal(asset.mime, 'application/pdf')
    assert.equal(asset.filename, `${kind}.pdf`)
    assert.equal(asset.bytes.subarray(0, 5).toString(), '%PDF-')
    assert.ok(asset.bytes.length > 200)
    assert.ok(asset.bytes.length <= 100 * 1024 * 1024)
    bodies.push(asset.bytes.toString('latin1'))
  }
  assert.equal(new Set(bodies).size, 3)
  assert.match(bodies[0], /strategy overview/)
  assert.match(bodies[1], /delivery checklist/)
  assert.match(bodies[2], /meeting note/)
})

test('sample image phrases send a labeled demo image, not a live photo', () => {
  assert.equal(sampleImageKind('sample image'), 'product')
  assert.equal(sampleImageKind('sample photo'), 'product')
  assert.equal(sampleImageKind('sample receipt'), 'receipt')
  assert.equal(sampleImageKind('sample invoice receipt'), 'invoice-receipt')
  assert.equal(sampleImageKind('sample receipt photo'), 'invoice-receipt')
  assert.equal(sampleImageKind('product photo'), '')
  assert.equal(sampleImageKind('receipt'), '')
  assert.equal(sampleImageKind('list projects'), '')
  assert.match(sampleImageCaption('product'), /not a live product photo/i)
  assert.match(sampleImageCaption('receipt'), /not a live receipt/i)
  assert.match(sampleImageCaption('receipt'), /2500 INR/)
  assert.match(sampleImageCaption('receipt'), /A-101/)
  assert.match(sampleImageCaption('invoice-receipt'), /not a live receipt/i)
  assert.match(sampleImageCaption('invoice-receipt'), /not the stored A-101 payment/i)
  assert.equal(sampleImageCaption('invoice-receipt').includes('13715'), false)
  for (const png of [sampleProductPng(), sampleReceiptPng()]) {
    assert.equal(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
    assert.ok(png.length > 100)
  }
  const invoice = sampleImageAsset('invoice-receipt')
  assert.equal(invoice.mime, 'image/jpeg')
  assert.equal(invoice.bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), true)
  assert.ok(invoice.bytes.length > 100)
})

test('stored record links use known public pages and do not invent a pin', async () => {
  assert.equal(helpPageUrl(), 'https://www.pbmp.grow24.ai/help')
  assert.equal(dashboardPageUrl(), 'https://www.pbmp.grow24.ai/')
  assert.equal(checkoutPageUrl(), 'https://payment.grow24.ai')
  assert.equal(projectPageUrl('alpha'), 'https://www.pbmp.grow24.ai/projects/alpha')
  assert.equal(projectPageUrl('../etc'), '')
  assert.equal(productPageUrl('PBMP-CORE'), 'https://www.pbmp.grow24.ai/products/PBMP-CORE')
  assert.equal(paymentPageUrl('A-101'), 'https://www.pbmp.grow24.ai/payments/A-101')
  assert.equal(wantsStoredRecord('help page'), true)
  assert.equal(wantsStoredRecord('help'), true)
  assert.equal(wantsStoredRecord('dashboard'), true)
  assert.equal(wantsStoredRecord('open dashboard'), true)
  assert.equal(wantsStoredRecord('dashboard manager'), true)
  assert.equal(wantsStoredRecord('page'), true)
  assert.equal(wantsStoredRecord('payment page'), true)
  assert.equal(wantsStoredRecord('open payment'), true)
  assert.equal(wantsStoredRecord('product search'), true)
  assert.equal(phraseForChoice('page_help'), 'help page')
  assert.equal(phraseForChoice('page_dashboard'), 'dashboard page')
  assert.equal(phraseForChoice('page_checkout'), 'checkout')
  assert.equal(phraseForChoice('page_payment:A-101'), 'payment record A-101')
  assert.equal(wantsStoredRecord('checkout'), true)
  assert.equal(phraseForChoice('page_project:alpha'), 'open project alpha')
  assert.equal(phraseForChoice('product:PBMP-CORE'), 'open product PBMP-CORE')
  assert.equal(readStoredPin({ latitude: null, longitude: null, name: 'Society office' }), null)
  assert.equal(readStoredPin({ latitude: '', longitude: '', name: 'A wing' }), null)
  const help = await storedRecordReply('help')
  assert.equal(help.cta.interactive.action.parameters.url, 'https://www.pbmp.grow24.ai/help')
  assert.equal(help.cta.interactive.action.parameters.display_text, 'Open help')
  const dashboard = await storedRecordReply('dashboard')
  assert.match(dashboard.text, /not clickable/i)
  assert.equal(dashboard.cta.interactive.action.parameters.url, 'https://www.pbmp.grow24.ai/')
  assert.equal(dashboard.cta.interactive.action.parameters.display_text, 'Open dashboard')
  assert.ok(Buffer.isBuffer(dashboard.imageBytes))
  assert.equal(dashboard.imageBytes[0], 0x89)
  assert.equal(dashboard.imageBytes[1], 0x50)
  const pages = await storedRecordReply('page')
  assert.equal(pages.list.interactive.type, 'list')
  assert.deepEqual(pages.list.interactive.action.sections[0].rows.map((row) => row.id), [
    'page_help',
    'page_dashboard',
    'page_checkout',
    'page_project:alpha',
    'product:PBMP-CORE',
    'page_payment:A-101',
  ])
  for (const row of pages.list.interactive.action.sections[0].rows) {
    assert.ok(row.title.length <= 24)
    assert.ok(phraseForChoice(row.id))
  }
  const checkout = await storedRecordReply('checkout')
  assert.match(checkout.text, /can move real money/i)
  assert.match(checkout.text, /not the stored society payment record/i)
  assert.equal(checkout.cta.interactive.action.parameters.url, 'https://payment.grow24.ai')
  assert.equal(checkout.cta.interactive.action.parameters.display_text, 'Open checkout')
  assert.ok(checkout.cta.interactive.action.parameters.display_text.length <= 20)
  const paymentPage = await storedRecordReply('payment page')
  assert.equal(paymentPage.cta.interactive.action.parameters.url, 'https://payment.grow24.ai')
  assert.equal(paymentPage.cta.interactive.action.parameters.display_text, 'Open checkout')
  const openPayment = await storedRecordReply('open payment')
  assert.equal(openPayment.cta.interactive.action.parameters.url, 'https://payment.grow24.ai')
  await ensureBusinessRecords()
  const paymentRecord = await storedRecordReply('payment record')
  assert.equal(paymentRecord.cta.interactive.action.parameters.url, 'https://www.pbmp.grow24.ai/payments/A-101')
  assert.equal(paymentRecord.cta.interactive.action.parameters.display_text, 'Open payment')
  const office = await storedRecordReply('society office')
  assert.equal(office.pin.latitude, 18.5067319)
  assert.equal(office.pin.longitude, 73.9031631)
  assert.match(office.text, /KPCT Mall/)
  const delivery = await storedRecordReply('delivery slots')
  assert.equal(delivery.text, 'PBMP has no stored delivery slots.')
  const booking = await storedRecordReply('booking')
  assert.equal(booking.text, 'PBMP has no stored booking slots.')
})

test('a stored budget chart is a PNG', () => {
  const png = projectChartPng({ projectId: 'alpha', budget: 10000000, actual: 7240000, currency: 'INR' })
  assert.equal(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
  assert.ok(png.length > 100)
})
