import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import {
  bacalhauJobSpec,
  bacalhauWorkerInput,
  readWhatsAppBacalhau,
  runWhatsAppBacalhau,
  splitNumbers,
} from './whatsapp-bacalhau.js'

test('Bacalhau WhatsApp commands are recognized', () => {
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau'), { action: 'status' })
  assert.deepEqual(readWhatsAppBacalhau('distributed computing'), { action: 'status' })
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau jobs'), { action: 'jobs' })
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau run 1, 2, -3'), { action: 'run', numbers: [1, 2, -3] })
  assert.equal(readWhatsAppBacalhau('Bacalhau run').numbers.length, 6)
  assert.equal(readWhatsAppBacalhau('Bacalhau run rm -rf /').action, 'usage')
  assert.equal(readWhatsAppBacalhau('list projects'), null)
  assert.equal(readWhatsAppBacalhau('distributed computing is useful'), null)
})

test('Bacalhau splits numbers and builds a fixed WASM task', () => {
  assert.deepEqual(splitNumbers([4, 8, 15, 16, 23, 42]), [[4, 16], [8, 23], [15, 42]])
  const spec = bacalhauJobSpec({ runId: 'abcd1234', shard: 2, total: 3, numbers: [8, 23], nodeId: 'n-1' })
  const task = spec.Job.Tasks[0]
  assert.equal(task.Engine.Type, 'wasm')
  assert.equal(task.Env.PBMP_SHARD, '2/3')
  assert.equal(task.Env.PBMP_NUMBERS, '8,23')
  assert.deepEqual(spec.Job.Constraints, [{ Key: 'name', Operator: '=', Values: ['n-1'] }])
  const archive = gunzipSync(Buffer.from(bacalhauWorkerInput().split(',')[1], 'base64'))
  assert.equal(archive.subarray(0, 9).toString(), 'main.wasm')
  assert.deepEqual([...archive.subarray(512, 516)], [0x00, 0x61, 0x73, 0x6d])
})

test('An unknown Bacalhau command explains the available commands', async () => {
  const reply = await runWhatsAppBacalhau('Bacalhau docker ubuntu')
  assert.match(reply, /Bacalhau run/)
})
