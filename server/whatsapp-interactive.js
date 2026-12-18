/** WhatsApp interactive replies. PBMP chooses the component and the stored question. */

import { productPageUrl, projectPageUrl } from './whatsapp-links.js'

export const CHOICE_PHRASES = {
  list_projects: 'list projects',
  bye_laws: 'what are the bye-laws',
  penalty: 'calculate the penalty',
  status_alpha: 'what is the status of project alpha',
  ticket_t1001: 'Show ticket T-1001',
  sales_core: 'show sales for product PBMP-CORE geography IN from 2026-01-01 to 2026-03-31',
  quorum: 'what is the quorum',
  dues_a101: 'show dues for unit A-101',
  rights: 'what are the member rights',
  obligations: 'what are the member obligations',
  sample_voice: 'sample voice',
  voice_reply: 'voice reply',
  whatsapp_call: 'whatsapp call',
  video_reply: 'video reply',
}

const PROJECT_SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/
const RULE_ID = /^[A-Za-z]{1,4}-\d{1,6}$/
const TICKET_ID = /^T-\d{1,8}$/i
const UNIT_ID = /^[A-Za-z]-\d{1,6}$/
const PRODUCT_ID = /^[A-Za-z0-9-]{1,32}$/
const GEOGRAPHY = /^[A-Za-z]{2}$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function phraseForChoice(choice) {
  const id = String(choice || '').trim()
  if (CHOICE_PHRASES[id]) return CHOICE_PHRASES[id]
  const project = id.match(/^project_(status|actuals|risks|benefits|get):(.+)$/)
  if (project && PROJECT_SLUG.test(project[2])) {
    const slug = project[2]
    if (project[1] === 'status') return `what is the status of project ${slug}`
    if (project[1] === 'actuals') return `show actuals for project ${slug}`
    if (project[1] === 'risks') return `show risks for project ${slug}`
    if (project[1] === 'benefits') return `show benefits for project ${slug}`
    return `show project ${slug}`
  }
  const rule = id.match(/^rule:(.+)$/)
  if (rule && RULE_ID.test(rule[1])) return `validate rule ${rule[1].toUpperCase()}`
  const ticket = id.match(/^ticket:(.+)$/)
  if (ticket && TICKET_ID.test(ticket[1])) return `Show ticket ${ticket[1].toUpperCase()}`
  const ticketAction = id.match(/^ticket_(cancel|escalate):(.+)$/)
  if (ticketAction && TICKET_ID.test(ticketAction[2])) {
    const ticketId = ticketAction[2].toUpperCase()
    return ticketAction[1] === 'cancel' ? `cancel ticket ${ticketId}` : `escalate ticket ${ticketId}`
  }
  const unit = id.match(/^(dues|penalty|payments):(.+)$/)
  if (unit && UNIT_ID.test(unit[2])) {
    const unitId = unit[2].toUpperCase()
    if (unit[1] === 'dues') return `show dues for unit ${unitId}`
    if (unit[1] === 'penalty') return `calculate the penalty for unit ${unitId}`
    return `show payments for unit ${unitId}`
  }
  if (id === 'page_help') return 'help page'
  if (id === 'page_dashboard') return 'dashboard page'
  if (id === 'page_checkout') return 'checkout'
  const page = id.match(/^(page_project|product|page_payment):(.+)$/)
  if (page && PROJECT_SLUG.test(page[2]) && page[1] === 'page_project') return `open project ${page[2]}`
  if (page && PRODUCT_ID.test(page[2]) && page[1] === 'product') return `open product ${page[2]}`
  if (page && UNIT_ID.test(page[2]) && page[1] === 'page_payment') return `payment record ${page[2].toUpperCase()}`
  const sales = id.match(/^(sales_forecast|sales_actual):([^:]+):([^:]+):([^:]+):([^:]+)$/)
  if (
    sales
    && PRODUCT_ID.test(sales[2])
    && GEOGRAPHY.test(sales[3])
    && ISO_DATE.test(sales[4])
    && ISO_DATE.test(sales[5])
  ) {
    const kind = sales[1] === 'sales_forecast' ? 'sales forecast' : 'sales'
    return `show ${kind} for product ${sales[2]} geography ${sales[3].toUpperCase()} from ${sales[4]} to ${sales[5]}`
  }
  return ''
}

function clip(text, max) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  if (!value) return ''
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(1, max - 1))}…`
}

function parseResult(result) {
  if (result && typeof result === 'object') return result
  try {
    return JSON.parse(String(result || ''))
  } catch {
    return null
  }
}

function projectIdFromQuestion(question) {
  const match = String(question || '').match(/\bproject\s+([A-Za-z0-9][A-Za-z0-9_-]{0,40})/i)
  return match && PROJECT_SLUG.test(match[1]) ? match[1] : ''
}

function safeProjectId(value) {
  const id = String(value || '').trim()
  return PROJECT_SLUG.test(id) ? id : ''
}

function buttonMessage(label, body, buttons) {
  const ready = buttons
    .filter((button) => button.id && button.title && phraseForChoice(button.id))
    .slice(0, 3)
    .map((button) => ({
      type: 'reply',
      reply: { id: button.id, title: clip(button.title, 20) },
    }))
  if (!ready.length) return null
  return {
    label,
    interactive: {
      type: 'button',
      body: { text: body },
      action: { buttons: ready },
    },
  }
}

function listMessage(label, body, button, sectionTitle, rows) {
  const ready = rows
    .filter((row) => row.id && row.title && phraseForChoice(row.id))
    .slice(0, 10)
    .map((row) => ({
      id: row.id,
      title: clip(row.title, 24),
      description: clip(row.description || '', 72) || undefined,
    }))
  if (!ready.length) return null
  return {
    label,
    interactive: {
      type: 'list',
      body: { text: body },
      action: {
        button: clip(button, 20),
        sections: [{ title: clip(sectionTitle, 24), rows: ready }],
      },
    },
  }
}

function projectButtons(projectId, current) {
  const options = [
    ['status', 'Status', `project_status:${projectId}`],
    ['actuals', 'Actuals', `project_actuals:${projectId}`],
    ['risks', 'Risks', `project_risks:${projectId}`],
    ['benefits', 'Benefits', `project_benefits:${projectId}`],
  ].filter(([kind]) => kind !== current)
  return buttonMessage(
    `Project ${projectId} buttons`,
    'Stored project figures for this project.',
    options.slice(0, 3).map(([, title, id]) => ({ id, title })),
  )
}

function projectChart(projectId, data) {
  const budget = Number(data?.budget)
  const actual = Number(data?.actual_cost)
  if (!projectId || !Number.isFinite(budget) || !Number.isFinite(actual)) return null
  const currency = String(data?.currency || '').trim()
  const caption = [
    `Stored budget ${budget}`,
    `actual cost ${actual}`,
    currency,
    data?.data_as_of ? `as of ${data.data_as_of}` : '',
  ].filter(Boolean).join(', ')
  return {
    label: `Chart: stored budget and actual cost for project ${projectId}`,
    image: { projectId, budget, actual, currency, caption: caption.slice(0, 1024) },
  }
}

function projectCarousel(projectId) {
  const cards = [
    ['Actuals', 'Stored budget and actual cost.', `project_actuals:${projectId}`, 'Actuals'],
    ['Risks', 'Stored project risks.', `project_risks:${projectId}`, 'Risks'],
    ['Benefits', 'Stored project benefits.', `project_benefits:${projectId}`, 'Benefits'],
  ]
  return {
    label: `Carousel: stored project ${projectId} actions`,
    carousel: {
      body: 'Stored project actions.',
      cards: cards.map(([title, body, buttonId, buttonTitle]) => ({
        title,
        body,
        buttonId,
        buttonTitle,
        url: '',
      })),
    },
  }
}

function storedBars(rows, labelOf, valueOf) {
  return (Array.isArray(rows) ? rows : [])
    .map((row, index) => ({ label: String(labelOf(row, index) || '').trim(), value: Number(valueOf(row, index)) }))
    .filter((bar) => bar.label && Number.isFinite(bar.value))
    .slice(0, 6)
}

function figureChart(label, title, bars, currency, captionParts) {
  if (!bars.length) return null
  const caption = captionParts.filter(Boolean).join(', ').slice(0, 1024)
  return {
    label,
    image: { title, bars, currency: String(currency || '').trim(), caption },
  }
}

function unitButtons(unitId, current) {
  const id = String(unitId || '').trim().toUpperCase()
  if (!UNIT_ID.test(id)) return null
  const options = [
    ['dues', 'Dues', `dues:${id}`],
    ['penalty', 'Penalty', `penalty:${id}`],
    ['payments', 'Payments', `payments:${id}`],
  ].filter(([kind]) => kind !== current)
  return buttonMessage(
    `Unit ${id} buttons`,
    `Stored figures for unit ${id}.`,
    options.map(([, title, choice]) => ({ id: choice, title })),
  )
}

function uniqueUnits(rows) {
  const seen = []
  for (const row of rows || []) {
    const id = String(row?.unit_id || '').trim().toUpperCase()
    if (UNIT_ID.test(id) && !seen.includes(id)) seen.push(id)
  }
  return seen
}

function salesButton(kind, rows) {
  const first = rows?.[0]
  const last = rows?.[rows.length - 1]
  const product = String(first?.product_id || '').trim()
  const geography = String(first?.geography || '').trim().toUpperCase()
  const start = String(first?.period_start || '').trim()
  const end = String(last?.period_end || '').trim()
  if (!PRODUCT_ID.test(product) || !GEOGRAPHY.test(geography) || !ISO_DATE.test(start) || !ISO_DATE.test(end)) {
    return null
  }
  const id = `${kind}:${product}:${geography}:${start}:${end}`
  const title = kind === 'sales_forecast' ? 'Sales forecast' : 'Sales actuals'
  return buttonMessage(title, 'Stored sales for the same product and dates.', [{ id, title }])
}

/** Follow-up controls built only from the stored tool result and the asked question. */
export function followUpMessages(intention, result, question) {
  const data = parseResult(result)
  if (!data) return []
  const asked = String(intention || '')
  const messages = []

  if (asked === 'list_projects') {
    const projects = Array.isArray(data.projects) ? data.projects : []
    const rows = projects.map((project) => {
      const id = safeProjectId(project.project_id)
      if (!id) return null
      return {
        id: `project_status:${id}`,
        title: project.name || id,
        description: project.status || id,
      }
    }).filter(Boolean)
    const list = listMessage('Stored project list', 'Stored projects.', 'View projects', 'Projects', rows)
    if (list) messages.push(list)
    if (rows.length === 1) {
      const url = projectPageUrl(rows[0].id.replace(/^project_status:/, ''))
      if (url) {
        messages.push({
          label: `Open project page ${url}`,
          interactive: {
            type: 'cta_url',
            body: { text: 'Stored project page.' },
            action: {
              name: 'cta_url',
              parameters: { display_text: 'Open project', url },
            },
          },
        })
      }
    }
    if (rows.length >= 2) {
      messages.push({
        label: 'Carousel: stored projects',
        carousel: {
          body: 'Stored projects.',
          cards: rows.slice(0, 10).map((row) => {
            const projectId = row.id.replace(/^project_status:/, '')
            return {
              title: row.title,
              body: row.description || row.title,
              buttonId: '',
              buttonTitle: 'Open project',
              url: projectPageUrl(projectId),
            }
          }).filter((card) => card.url),
        },
      })
    }
  }

  if (asked === 'evaluate_project_status' || asked === 'get_project' || asked === 'get_project_actuals') {
    const projectId = safeProjectId(data.project_id) || projectIdFromQuestion(question)
    const chart = projectChart(projectId, data)
    if (chart) messages.push(chart)
    const current = asked === 'get_project_actuals' ? 'actuals' : asked === 'get_project' ? 'get' : 'status'
    const buttons = projectButtons(projectId, current)
    if (buttons) messages.push(buttons)
    if (projectId && asked === 'evaluate_project_status') messages.push(projectCarousel(projectId))
    const url = projectPageUrl(projectId)
    if (url) {
      messages.push({
        label: `Open project page ${url}`,
        interactive: {
          type: 'cta_url',
          body: { text: 'Stored project page.' },
          action: {
            name: 'cta_url',
            parameters: { display_text: 'Open project', url },
          },
        },
      })
    }
  }

  if (asked === 'get_project_risks') {
    const projectId = safeProjectId(data.project_id) || projectIdFromQuestion(question)
    const risks = Array.isArray(data.risks) ? data.risks : []
    const list = listMessage(
      'Stored risk list',
      'Stored project risks.',
      'View risks',
      'Risks',
      risks.map((risk) => ({
        id: `project_status:${projectId}`,
        title: risk.title || 'Risk',
        description: [risk.severity, risk.status].filter(Boolean).join(', '),
      })),
    )
    if (list) messages.push(list)
    if (projectId && risks.length >= 2) {
      messages.push({
        label: `Carousel: stored risks for project ${projectId}`,
        carousel: {
          body: 'Stored project risks.',
          cards: risks.slice(0, 10).map((risk) => ({
            title: risk.title || 'Risk',
            body: [risk.title, [risk.severity, risk.status].filter(Boolean).join(', ')].filter(Boolean).join('\n'),
            buttonId: `project_status:${projectId}`,
            buttonTitle: 'Status',
            url: '',
          })),
        },
      })
    }
    const buttons = projectButtons(projectId, 'risks')
    if (buttons) messages.push(buttons)
  }

  if (asked === 'get_project_benefits') {
    const projectId = safeProjectId(data.project_id) || projectIdFromQuestion(question)
    const benefits = Array.isArray(data.benefits) ? data.benefits : Array.isArray(data) ? data : []
    const bars = storedBars(benefits, (row, index) => `B${index + 1}`, (row) => row.amount)
    const chart = figureChart(
      `Chart: stored benefits for project ${projectId || 'project'}`,
      `BENEFITS ${projectId || ''}`.trim(),
      bars,
      benefits.find((row) => row?.currency)?.currency,
      benefits.slice(0, 6).map((row) => `${row.title || 'Benefit'} ${row.amount} ${row.currency || ''}`.trim()),
    )
    if (chart) messages.push(chart)
    const buttons = projectButtons(projectId, 'benefits')
    if (buttons) messages.push(buttons)
  }

  if (asked === 'retrieve_bye_law' || asked === 'retrieve_rights' || asked === 'retrieve_obligations') {
    const rules = Array.isArray(data.rules) ? data.rules : []
    const list = listMessage(
      'Stored bye-law list',
      'Stored bye-law rules.',
      'View rules',
      'Rules',
      rules.map((rule) => {
        const id = String(rule.rule_id || '').trim()
        if (!RULE_ID.test(id)) return null
        return { id: `rule:${id}`, title: rule.title || id, description: `${id} ${rule.kind || ''}`.trim() }
      }).filter(Boolean),
    )
    if (list) messages.push(list)
  }

  if (asked === 'validate_rule') {
    const buttons = buttonMessage('Bye-law buttons', 'Stored bye-law questions.', [
      { id: 'rights', title: 'Rights' },
      { id: 'obligations', title: 'Obligations' },
      { id: 'bye_laws', title: 'Bye-laws' },
    ])
    if (buttons) messages.push(buttons)
  }

  if (asked === 'raise_ticket') {
    const id = String(data.ticket_id || '').trim().toUpperCase()
    const status = String(data.status || '').trim().toLowerCase()
    if (TICKET_ID.test(id)) {
      const buttons = [{ id: `ticket:${id}`, title: 'Status' }]
      if (status !== 'cancelled' && status !== 'escalated') buttons.push({ id: `ticket_escalate:${id}`, title: 'Escalate' })
      if (status !== 'cancelled') buttons.push({ id: `ticket_cancel:${id}`, title: 'Cancel' })
      const follow = buttonMessage(`Ticket ${id} buttons`, `Stored ticket ${id}.`, buttons)
      if (follow) messages.push(follow)
    }
  }

  if (asked === 'retrieve_ticket_status' || asked === 'modify_ticket' || asked === 'cancel_ticket' || asked === 'escalate_ticket') {
    const tickets = Array.isArray(data.tickets) ? data.tickets : []
    if (asked === 'retrieve_ticket_status' && tickets.length > 1) {
      const list = listMessage(
        'Stored ticket list',
        'Stored tickets.',
        'View tickets',
        'Tickets',
        tickets.map((ticket) => {
          const id = String(ticket.ticket_id || '').trim()
          if (!TICKET_ID.test(id)) return null
          return { id: `ticket:${id}`, title: ticket.title || id, description: `${id} ${ticket.status || ''}`.trim() }
        }).filter(Boolean),
      )
      if (list) messages.push(list)
    }
    if (tickets.length === 1) {
      const ticket = tickets[0]
      const id = String(ticket.ticket_id || '').trim().toUpperCase()
      const status = String(ticket.status || '').trim().toLowerCase()
      if (TICKET_ID.test(id)) {
        const buttons = []
        if (asked !== 'retrieve_ticket_status') buttons.push({ id: `ticket:${id}`, title: 'Status' })
        if (status !== 'cancelled' && status !== 'escalated') buttons.push({ id: `ticket_escalate:${id}`, title: 'Escalate' })
        if (status !== 'cancelled') buttons.push({ id: `ticket_cancel:${id}`, title: 'Cancel' })
        const follow = buttonMessage(`Ticket ${id} buttons`, `Stored ticket ${id}.`, buttons)
        if (follow) messages.push(follow)
      }
    }
  }

  if (asked === 'retrieve_dues' || asked === 'calculate_penalty' || asked === 'retrieve_payments') {
    const rows = asked === 'retrieve_dues'
      ? (Array.isArray(data) ? data : data.dues || [])
      : asked === 'calculate_penalty'
        ? (data.rows || [])
        : (data.payments || [])
    const valueKey = asked === 'calculate_penalty' ? 'penalty' : 'amount'
    const bars = storedBars(
      rows,
      (row) => String(row.period || row.paid_on || row.unit_id || '').trim(),
      (row) => row[valueKey],
    )
    const chartTitle = asked === 'calculate_penalty' ? 'PENALTY' : asked === 'retrieve_payments' ? 'PAYMENTS' : 'DUES'
    const chart = figureChart(
      `Chart: stored ${chartTitle.toLowerCase()}`,
      chartTitle,
      bars,
      rows.find((row) => row?.currency)?.currency,
      rows.slice(0, 6).map((row) => `${row.unit_id || ''} ${row[valueKey]} ${row.currency || ''}`.trim()),
    )
    if (chart) messages.push(chart)
    const units = uniqueUnits(rows)
    if (units.length > 1) {
      const kind = asked === 'calculate_penalty' ? 'penalty' : asked === 'retrieve_payments' ? 'payments' : 'dues'
      const list = listMessage(
        'Stored unit list',
        'Stored units.',
        'View units',
        'Units',
        units.map((id) => ({ id: `${kind}:${id}`, title: id, description: 'Stored unit' })),
      )
      if (list) messages.push(list)
    } else if (units.length === 1) {
      const current = asked === 'calculate_penalty' ? 'penalty' : asked === 'retrieve_payments' ? 'payments' : 'dues'
      const buttons = unitButtons(units[0], current)
      if (buttons) messages.push(buttons)
    }
  }

  if (asked === 'retrieve_sales' || asked === 'retrieve_sales_forecast') {
    const rows = Array.isArray(data.rows) ? data.rows : Array.isArray(data) ? data : []
    const bars = storedBars(rows, (row) => String(row.period_start || '').trim(), (row) => row.revenue)
    const chart = figureChart(
      asked === 'retrieve_sales_forecast' ? 'Chart: stored sales forecast' : 'Chart: stored sales actuals',
      asked === 'retrieve_sales_forecast' ? 'SALES FORECAST' : 'SALES',
      bars,
      rows.find((row) => row?.currency)?.currency,
      rows.slice(0, 6).map((row) => `${row.period_start || ''} revenue ${row.revenue} ${row.currency || ''}`.trim()),
    )
    if (chart) messages.push(chart)
    const button = salesButton(asked === 'retrieve_sales' ? 'sales_forecast' : 'sales_actual', rows)
    if (button) messages.push(button)
    const productId = String(rows[0]?.product_id || '').trim()
    const url = productPageUrl(productId)
    if (url) {
      messages.push({
        label: `Open product page ${url}`,
        interactive: {
          type: 'cta_url',
          body: { text: 'Stored product page.' },
          action: {
            name: 'cta_url',
            parameters: { display_text: 'Open product', url },
          },
        },
      })
    }
  }

  return messages.filter(Boolean)
}

export function wantsMenu(text) {
  // Strip trailing punctuation so "Hello." / "Hi!" still open the menu once.
  const value = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[!?.,…]+$/u, '')
    .trim()
  return ['hello', 'hi', 'menu', 'start', 'options', 'namaste'].includes(value)
}

export function menuMessages() {
  return [
    {
      label: 'Menu buttons: List projects, Bye-laws, Penalty',
      interactive: {
        type: 'button',
        body: { text: 'Choose a stored PBMP question.' },
        action: {
          buttons: [
            { type: 'reply', reply: { id: 'list_projects', title: 'List projects' } },
            { type: 'reply', reply: { id: 'bye_laws', title: 'Bye-laws' } },
            { type: 'reply', reply: { id: 'penalty', title: 'Penalty' } },
          ],
        },
      },
    },
    {
      label: 'Menu list: project status, ticket T-1001, sales, quorum, dues, rights, obligations, sample voice, WhatsApp call',
      interactive: {
        type: 'list',
        body: { text: 'More stored questions.' },
        action: {
          button: 'View options',
          sections: [
            {
              title: 'PBMP',
              rows: [
                { id: 'status_alpha', title: 'Project status', description: 'Status of project alpha' },
                { id: 'ticket_t1001', title: 'Ticket T-1001', description: 'Lift lobby light' },
                { id: 'sales_core', title: 'Sales actuals', description: 'PBMP-CORE, India, Q1' },
                { id: 'quorum', title: 'Quorum', description: 'Stored governance rule' },
                { id: 'dues_a101', title: 'Dues A-101', description: 'Stored demo dues' },
                { id: 'rights', title: 'Member rights', description: 'Stored bye-law rights' },
                { id: 'obligations', title: 'Obligations', description: 'Stored bye-law duties' },
                { id: 'share_location', title: 'Share location', description: 'Send the pin you share' },
                { id: 'sample_voice', title: 'Sample voice', description: 'TTS sample voice note' },
                { id: 'whatsapp_call', title: 'WhatsApp call', description: 'Calling is not available' },
              ],
            },
          ],
        },
      },
    },
    {
      label: 'Open PBMP: https://pbmp.grow24.ai',
      interactive: {
        type: 'cta_url',
        body: { text: 'Open the PBMP workbench.' },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: 'Open PBMP',
            url: 'https://pbmp.grow24.ai',
          },
        },
      },
    },
  ]
}
