import assert from 'node:assert/strict'
import test from 'node:test'
import { readWhatsAppToolCall, runWhatsAppToolCall } from './whatsapp-tool.js'

test('Tool Math.js##(Sum(3,4)) reads the library function and arguments', () => {
  const call = readWhatsAppToolCall('Tool Math.js##(Sum(3,4))')
  assert.equal(call.library, 'Math.js')
  assert.equal(call.functionName, 'Sum')
  assert.deepEqual(call.args, [3, 4])
  assert.equal(readWhatsAppToolCall('list projects'), null)
})

test('Math.js Sum returns the added result', () => {
  assert.equal(runWhatsAppToolCall('Tool Math.js##(Sum(3,4))'), 'Math.js Sum(3, 4)\n7')
  assert.match(runWhatsAppToolCall('Tool'), /Tool Math\.js##\(Sum\(3,4\)\)/)
  assert.match(runWhatsAppToolCall('Tool Unknown.js##(Sum(3,4))'), /cannot call the library/)
})
