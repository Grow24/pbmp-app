import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isPublicWorkbenchPath,
  readPresentedKey,
  workbenchAuthRequired,
  workbenchKeyMatches,
} from './workbench-auth.js'

test('workbench stays open until a key is set', () => {
  assert.equal(workbenchAuthRequired({}), false)
  assert.equal(workbenchKeyMatches('', {}), true)
})

test('a configured workbench key must match', () => {
  const env = { PBMP_WORKBENCH_KEY: 'secret-key' }
  assert.equal(workbenchAuthRequired(env), true)
  assert.equal(workbenchKeyMatches('secret-key', env), true)
  assert.equal(workbenchKeyMatches('other', env), false)
})

test('the presented key can come from a header or cookie', () => {
  assert.equal(readPresentedKey({ headers: { 'x-pbmp-workbench-key': 'abc' } }), 'abc')
  assert.equal(readPresentedKey({ headers: { cookie: 'pbmp_workbench_key=from-cookie' } }), 'from-cookie')
})

test('health, login, and WhatsApp stay reachable without the workbench key', () => {
  assert.equal(isPublicWorkbenchPath('/api/health'), true)
  assert.equal(isPublicWorkbenchPath('/api/workbench/session'), true)
  assert.equal(isPublicWorkbenchPath('/api/channels/whatsapp'), true)
  assert.equal(isPublicWorkbenchPath('/api/ai/chat'), false)
})
