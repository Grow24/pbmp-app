/** Bacalhau adapter used by the PBMP Execution Manager. */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const WORKER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bacalhau', 'main.wasm')
const TASK_COUNT = 3
const LOCAL_PORT = 1234

let managed = null

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

export function splitNumbers(numbers, tasks = TASK_COUNT) {
  const count = Math.max(1, Math.min(tasks, numbers.length || 1))
  const shards = Array.from({ length: count }, () => [])
  numbers.forEach((value, index) => {
    shards[index % count].push(value)
  })
  return shards
}

function tarEntry(name, data) {
  const header = Buffer.alloc(512)
  header.write(name, 0, 100, 'utf8')
  header.write('0000644\0', 100, 8, 'utf8')
  header.write('0000000\0', 108, 8, 'utf8')
  header.write('0000000\0', 116, 8, 'utf8')
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'utf8')
  header.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136, 12, 'utf8')
  header.fill(0x20, 148, 156)
  header.write('0', 156, 1, 'utf8')
  header.write('ustar\0', 257, 6, 'utf8')
  header.write('00', 263, 2, 'utf8')
  let sum = 0
  for (const byte of header) sum += byte
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'utf8')
  const padding = Buffer.alloc((512 - (data.length % 512)) % 512)
  return Buffer.concat([header, data, padding])
}

let workerArchive = ''
export function bacalhauWorkerInput() {
  if (workerArchive) return workerArchive
  const wasm = fs.readFileSync(WORKER_PATH)
  const tar = Buffer.concat([tarEntry('main.wasm', wasm), Buffer.alloc(1024)])
  workerArchive = `data:application/gzip;base64,${gzipSync(tar).toString('base64')}`
  return workerArchive
}

export function bacalhauJobSpec({ runId, shard, total, numbers, nodeId = '', gpu = false }) {
  return {
    Job: {
      Name: `pbmp-${runId}-${shard}`,
      Namespace: 'default',
      Type: 'batch',
      Count: 1,
      Labels: { pbmp: 'whatsapp', run: runId, shard: String(shard) },
      ...(nodeId ? { Constraints: [{ Key: 'name', Operator: '=', Values: [nodeId] }] } : {}),
      Tasks: [
        {
          Name: 'main',
          Engine: {
            Type: 'wasm',
            Params: { EntryModule: 'main.wasm', Entrypoint: '_start', Parameters: [] },
          },
          Env: {
            PBMP_SHARD: `${shard}/${total}`,
            PBMP_NUMBERS: numbers.join(','),
          },
          InputSources: [
            {
              Alias: '',
              Source: { Type: 'inline', Params: { URL: bacalhauWorkerInput() } },
              Target: 'main.wasm',
            },
          ],
          Publisher: { Type: '' },
          Resources: { CPU: '0.1', Memory: '64mb', ...(gpu ? { GPU: '1' } : {}) },
          Timeouts: { ExecutionTimeout: 30 },
        },
      ],
    },
  }
}

function binaryPath(env) {
  const configured = envFirst(env, ['BACALHAU_BIN'])
  if (configured) return configured
  for (const candidate of ['/usr/local/bin/bacalhau', '/usr/bin/bacalhau']) {
    if (fs.existsSync(candidate)) return candidate
  }
  return ''
}

async function api(base, route, { method = 'GET', body, apiKey } = {}) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`Bacalhau ${route} returned ${response.status}`)
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return { text }
  }
}

async function alive(base, apiKey) {
  try {
    const body = await api(base, '/api/v1/agent/alive', { apiKey })
    return String(body?.Status || '').toUpperCase() === 'OK'
  } catch {
    return false
  }
}

let starting = null

async function ensureCluster(env) {
  if (starting) return starting
  starting = openCluster(env).finally(() => {
    starting = null
  })
  return starting
}

async function openCluster(env) {
  const external = envFirst(env, ['BACALHAU_API_URL']).replace(/\/+$/, '')
  const apiKey = envFirst(env, ['BACALHAU_API_KEY'])
  if (external) {
    if (!(await alive(external, apiKey))) throw new Error('The configured Bacalhau cluster is not reachable.')
    return { base: external, apiKey }
  }
  const base = `http://127.0.0.1:${LOCAL_PORT}`
  if (await alive(base, apiKey)) return { base, apiKey }
  if (!managed) {
    const bin = binaryPath(env)
    if (!bin) throw new Error('Bacalhau is not installed on this server.')
    const dataDir = envFirst(env, ['BACALHAU_DATA_DIR']) || path.join(os.tmpdir(), 'pbmp-bacalhau')
    fs.mkdirSync(dataDir, { recursive: true })
    const children = []
    const location = envFirst(env, ['PBMP_EXECUTION_LOCATION']) || 'pbmp-server'
    const provider = envFirst(env, ['PBMP_EXECUTION_PROVIDER']) || 'private'
    const start = (name, args) => {
      const dir = path.join(dataDir, name)
      fs.mkdirSync(dir, { recursive: true })
      const labels = path.join(dir, 'pbmp-labels.yaml')
      fs.writeFileSync(labels, [
        'Labels:',
        `  pbmp-provider: ${JSON.stringify(provider)}`,
        `  pbmp-location: ${JSON.stringify(location)}`,
        `  pbmp-node: ${JSON.stringify(name)}`,
        '',
      ].join('\n'))
      const child = spawn(bin, [
        'serve',
        '--config', labels,
        ...args,
        '--api-host', '127.0.0.1',
        '--data-dir', dir,
        '--config', 'WebUI.Enabled=false',
        '--config', 'Publishers.Disabled=local',
      ], {
        env: {
          ...process.env,
          BACALHAU_DIR: dir,
          BACALHAU_UPDATE_CHECKER_ENDPOINT: '',
        },
        stdio: 'ignore',
        detached: false,
      })
      child.on('error', () => {})
      children.push(child)
      return child
    }
    const orchestrator = start('orchestrator', [
      '--orchestrator',
      '--compute',
      '--api-port', String(LOCAL_PORT),
      '--config', 'Orchestrator.Host=127.0.0.1',
    ])
    managed = { children, orchestrator }
    process.once('exit', () => {
      for (const child of children) {
        if (child.exitCode == null) child.kill()
      }
    })
    orchestrator.on('exit', () => {
      for (const child of children) {
        if (child !== orchestrator && child.exitCode == null) child.kill()
      }
      if (managed?.orchestrator === orchestrator) managed = null
    })
    orchestrator.on('error', () => {
      if (managed?.orchestrator === orchestrator) managed = null
    })
    for (let i = 0; i < 40 && !(await alive(base, apiKey)); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    for (let index = 2; index <= TASK_COUNT; index += 1) {
      start(`compute-${index}`, [
        '--compute',
        '--api-port', String(LOCAL_PORT + index),
        '--config', 'Compute.Orchestrators=nats://127.0.0.1:4222',
      ])
    }
  }
  for (let i = 0; i < 40; i += 1) {
    if (await alive(base, apiKey)) {
      const nodes = await listNodes(base, apiKey).catch(() => [])
      const ready = nodes.filter((node) => node.ready)
      if (ready.length >= TASK_COUNT || (ready.length && i >= 16)) return { base, apiKey }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('Bacalhau did not start in time.')
}

function nodeGpu(info) {
  const labels = info?.Labels || {}
  const named = Object.entries(labels).find(([key]) => /^GPU-\d+$/i.test(key))
  const capacity = info?.ComputeNodeInfo?.MaxCapacity?.GPU
  const count = Number(capacity || 0)
  if (!named && !(count > 0)) return null
  return {
    name: named ? String(named[1]) : 'GPU',
    count: count > 0 ? count : 1,
  }
}

async function listNodes(base, apiKey) {
  const body = await api(base, '/api/v1/orchestrator/nodes', { apiKey })
  return (body?.Nodes || []).map((node) => {
    const info = node?.Info || {}
    const labels = info.Labels || {}
    return {
      id: String(info.NodeID || ''),
      type: String(info.NodeType || ''),
      status: String(node?.ConnectionState?.Status || node?.Connection || ''),
      ready: String(node?.ConnectionState?.Status || node?.Connection || 'CONNECTED').toUpperCase() === 'CONNECTED',
      engines: info?.ComputeNodeInfo?.ExecutionEngines || [],
      provider: String(labels['pbmp-provider'] || 'private').toLowerCase(),
      location: String(labels['pbmp-location'] || 'unlabelled'),
      gpu: nodeGpu(info),
    }
  }).filter((node) => node.id)
}

export function shortExecutionId(id) {
  const value = String(id || '')
  const match = value.match(/^([a-z]-)([a-f0-9]{8})/)
  return match ? `${match[1]}${match[2]}` : value
}

export function readTaskOutput(stdout) {
  const text = String(stdout || '')
  const sum = text.match(/^Sum:\s*(-?\d+)/m)
  const numbers = text.match(/^Numbers:\s*(.*)$/m)
  return {
    sum: sum ? Number(sum[1]) : null,
    numbers: numbers ? numbers[1].trim() : '',
    bytes: Buffer.byteLength(text),
  }
}

async function waitForJob(cluster, jobId) {
  for (let i = 0; i < 40; i += 1) {
    const body = await api(cluster.base, `/api/v1/orchestrator/jobs/${encodeURIComponent(jobId)}`, { apiKey: cluster.apiKey })
    const state = String(body?.Job?.State?.StateType || body?.State?.StateType || '')
    if (['Completed', 'Failed', 'Stopped'].includes(state)) {
      const executions = await api(cluster.base, `/api/v1/orchestrator/jobs/${encodeURIComponent(jobId)}/executions`, { apiKey: cluster.apiKey })
      const execution = (executions?.Items || [])[0] || {}
      return {
        state,
        nodeId: String(execution.NodeID || ''),
        output: readTaskOutput(execution?.RunOutput?.Stdout),
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return { state: 'Timed out', nodeId: '', output: { sum: null, numbers: '' } }
}

async function submitShard(cluster, request) {
  const spec = bacalhauJobSpec(request)
  const created = await api(cluster.base, '/api/v1/orchestrator/jobs', { method: 'PUT', body: spec, apiKey: cluster.apiKey })
  const jobId = String(created?.JobID || '')
  if (!jobId) throw new Error('Bacalhau did not return a job id.')
  return jobId
}

export async function inspectBacalhau(env = process.env) {
  const cluster = await ensureCluster(env)
  const [version, nodes] = await Promise.all([
    api(cluster.base, '/api/v1/agent/version', { apiKey: cluster.apiKey }),
    listNodes(cluster.base, cluster.apiKey),
  ])
  return {
    available: true,
    version: String(version?.GitVersion || ''),
    nodes: nodes.filter((node) => node.ready),
  }
}

export async function runBacalhauSum({ numbers, nodes, gpu = false }, env = process.env) {
  const cluster = await ensureCluster(env)
  const eligible = nodes || await listNodes(cluster.base, cluster.apiKey)
  if (!eligible.length) throw new Error('No eligible Bacalhau compute node is available.')
  const shards = splitNumbers(numbers)
  const runId = randomBytes(4).toString('hex')
  const archiveBytes = Buffer.byteLength(bacalhauWorkerInput())
  const finished = await Promise.all(shards.map(async (shardNumbers, index) => {
    const started = Date.now()
    const first = eligible[index % eligible.length]
    let node = first
    let jobId = ''
    let result = null
    let attempts = 0
    for (let attempt = 0; attempt < 3; attempt += 1) {
      attempts += 1
      try {
        jobId = await submitShard(cluster, {
          runId: attempt ? `${runId}r` : runId,
          shard: index + 1,
          total: shards.length,
          numbers: shardNumbers,
          nodeId: node.id,
          gpu,
        })
        result = await waitForJob(cluster, jobId)
      } catch (error) {
        result = { state: 'Failed', nodeId: node.id, output: { sum: null, numbers: '', bytes: 0 }, error: error?.message || String(error) }
      }
      if (result.state === 'Completed' && result.output.sum != null) break
      await new Promise((resolve) => setTimeout(resolve, 700))
      if (attempt === 0) continue
      const alternative = eligible.find((item) => item.id !== node.id)
      if (!alternative) break
      node = alternative
    }
    return {
      shard: index + 1,
      numbers: shardNumbers,
      jobId,
      nodeId: result?.nodeId || node.id,
      location: node.location,
      provider: node.provider,
      gpu: node.gpu,
      state: result?.state || 'Failed',
      sum: result?.output?.sum ?? null,
      attempts,
      durationMs: Date.now() - started,
      networkBytes: archiveBytes + Buffer.byteLength(shardNumbers.join(',')) + (result?.output?.bytes || 0),
    }
  }))
  return { runId, tasks: finished }
}
