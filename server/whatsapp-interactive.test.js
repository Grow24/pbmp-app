import assert from 'node:assert/strict'
import test from 'node:test'
import { menuMessages, phraseForChoice, wantsMenu } from './whatsapp-interactive.js'
import { readWhatsAppTexts } from './whatsapp-channel.js'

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
    assert.ok(phraseForChoice(row.id))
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
