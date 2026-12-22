import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatWhatsAppApiConfigReply,
  readWhatsAppApiConfigCommand,
  redactWhatsAppApiConfigText,
  splitStoredApiConfig,
} from './whatsapp-api-config.js'

test('Set Always stores one provider API configuration', () => {
  const command = readWhatsAppApiConfigCommand('Set Always openai billing/admin { "admin_key": "secret-value", "method": "GET" }')
  assert.equal(command.scope, 'always')
  assert.equal(command.provider, 'openai')
  assert.equal(command.api, 'billing/admin')
  assert.equal(command.values.method, 'GET')
  assert.match(formatWhatsAppApiConfigReply(command), /Saved Always configuration for openai billing\/admin/)
  assert.match(redactWhatsAppApiConfigText('Set Always openai billing/admin { "admin_key": "secret-value" }'), /\[hidden\]/)
  assert.equal(redactWhatsAppApiConfigText('Set Always openai billing/admin { "admin_key": "secret-value" }').includes('secret-value'), false)
})

test('Set ALL stores configuration for every provider', () => {
  const command = readWhatsAppApiConfigCommand('Set ALL Session { "method": "GET" }')
  assert.equal(command.scope, 'session')
  assert.equal(command.provider, '*')
  assert.equal(command.api, '*')
  assert.equal(command.values.method, 'GET')
})

test('stored secret keys are separated from API input values', () => {
  const split = splitStoredApiConfig({ admin_key: 'abc', method: 'GET', model: 'gpt-4o-mini' })
  assert.equal(split.key, 'abc')
  assert.deepEqual(split.input, { method: 'GET', model: 'gpt-4o-mini' })
})

test('ordinary WhatsApp text is not a configuration command', () => {
  assert.equal(readWhatsAppApiConfigCommand('OpenAI v1/models {}'), null)
  assert.equal(readWhatsAppApiConfigCommand('list projects'), null)
})
