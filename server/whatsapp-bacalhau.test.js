import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import {
  bacalhauJobSpec,
  bacalhauWorkerInput,
  splitNumbers,
} from './execution-bacalhau.js'
import { chooseExecution, validateExecutionRequest } from './execution-manager.js'
import { runLocalSum } from './execution-local.js'
import { readWhatsAppBacalhau, runWhatsAppBacalhau } from './whatsapp-bacalhau.js'

test('Bacalhau WhatsApp commands are recognized', () => {
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau'), { action: 'status' })
  assert.deepEqual(readWhatsAppBacalhau('distributed computing'), { action: 'status' })
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau jobs'), { action: 'jobs' })
  assert.equal(readWhatsAppBacalhau('Bacalhau run 1, 2, -3').mode, 'distributed-private')
  assert.deepEqual(readWhatsAppBacalhau('Bacalhau run 1, 2, -3').numbers, [1, 2, -3])
  assert.equal(readWhatsAppBacalhau('Bacalhau local 1,2').dataLocation, 'local')
  assert.equal(readWhatsAppBacalhau('Bacalhau gpu 1,2').requireGpu, true)
  assert.equal(readWhatsAppBacalhau('Bacalhau run').numbers.length, 6)
  assert.equal(readWhatsAppBacalhau('Bacalhau run rm -rf /').action, 'usage')
  assert.equal(readWhatsAppBacalhau('list projects'), null)
  assert.equal(readWhatsAppBacalhau('distributed computing is useful'), null)
  assert.equal(readWhatsAppBacalhau('execute the plan'), null)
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

test('The Execution Manager enforces locality, GPU and approved workloads', () => {
  assert.equal(validateExecutionRequest({ numbers: [1], image: 'ubuntu' }).ok, false)
  assert.equal(validateExecutionRequest({ numbers: [1], workload: 'shell' }).ok, false)
  const local = validateExecutionRequest({ numbers: [1, 2], mode: 'local-only' }).request
  const inventory = {
    local: { available: true, gpu: null },
    bacalhau: { nodes: [{ id: 'n-1', provider: 'private', gpu: { name: 'GPU' } }, { id: 'n-2', provider: 'cloud', gpu: null }] },
  }
  assert.equal(chooseExecution(local, inventory).strategy, 'local')
  assert.equal(chooseExecution({ ...local, requireGpu: true }, inventory).ok, false)
  const distributed = validateExecutionRequest({ numbers: [1], mode: 'distributed-private' }).request
  assert.deepEqual(chooseExecution(distributed, inventory).nodes.map((node) => node.id), ['n-1'])
  assert.equal(chooseExecution(distributed, { local: inventory.local, bacalhau: { nodes: [] } }).ok, false)
})

test('The local executor runs the approved sum without Bacalhau', async () => {
  const result = await runLocalSum({ numbers: [4, 8, -2] })
  assert.equal(result.tasks[0].state, 'Completed')
  assert.equal(result.tasks[0].sum, 10)
  assert.equal(result.tasks[0].networkBytes, 0)
  const reply = await runWhatsAppBacalhau('Bacalhau local 4,8,-2')
  assert.match(reply, /Local executor job completed/)
  assert.match(reply, /kept on this machine/)
  assert.match(reply, /Total sum: 10/)
})

test('An unknown Bacalhau command explains the available commands', async () => {
  const reply = await runWhatsAppBacalhau('Bacalhau docker ubuntu')
  assert.match(reply, /Bacalhau run/)
})
