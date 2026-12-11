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
import { cardChartPng } from './whatsapp-chart.js'
import { choiceFromFlowReply, configuredFlowId, flowMessage, wantsFlow } from './whatsapp-flow.js'
import { readFileSync } from 'node:fs'

test('menu words open the stored question menu', () => {
  assert.equal(wantsMenu('Hello'), true)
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

test('a stored budget chart is a PNG', () => {
  const png = projectChartPng({ projectId: 'alpha', budget: 10000000, actual: 7240000, currency: 'INR' })
  assert.equal(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
  assert.ok(png.length > 100)
})
