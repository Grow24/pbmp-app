import assert from 'node:assert/strict'
import test from 'node:test'
import {
  loadedThreadSystemPrompt,
  readWhatsAppThreadCommand,
  threadNameKey,
  whatsAppAgentThreadId,
  whatsAppThreadUsage,
} from './whatsapp-thread.js'

test('thread commands accept the numbered WhatsApp phrases', () => {
  assert.deepEqual(readWhatsAppThreadCommand('29. Load thread sales plan'), {
    action: 'load',
    name: 'sales plan',
    nameKey: 'sales plan',
  })
  assert.equal(readWhatsAppThreadCommand('Release thread sales plan').action, 'release')
  assert.equal(readWhatsAppThreadCommand('show thread Sales Plan').nameKey, 'sales plan')
  assert.equal(readWhatsAppThreadCommand('Load thread').name, '')
  assert.equal(readWhatsAppThreadCommand('Analyze opportunity United Oil'), null)
  assert.equal(threadNameKey('  Sales   Plan '), 'sales plan')
})

test('a loaded thread gets its own agent thread id and prompt', () => {
  assert.equal(whatsAppAgentThreadId('9198', null), 'whatsapp:9198')
  assert.equal(
    whatsAppAgentThreadId('9198', { name_key: 'sales plan' }),
    'whatsapp:9198:thread:sales plan',
  )
  assert.match(loadedThreadSystemPrompt({ name: 'sales plan', prompt: 'Keep the pricing decision.' }), /Keep the pricing decision/)
  assert.match(whatsAppThreadUsage(), /Load thread sales plan/)
})
