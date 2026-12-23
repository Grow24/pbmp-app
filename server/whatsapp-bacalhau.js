/** Run a fixed Bacalhau distributed job from WhatsApp. */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const WORKER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bacalhau', 'main.wasm')
const DEFAULT_NUMBERS = [4, 8, 15, 16, 23, 42]
const MAX_NUMBERS = 30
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

export function bacalhauUsage() {
  return [
    'Bacalhau distributed computing is ready.',
    'Bacalhau - show the compute cluster',
    'Bacalhau run - split numbers across distributed tasks',
    'Bacalhau run 4,8,15,16,23,42 - split your own numbers',
    'Bacalhau jobs - list recent distributed jobs',
  ].join('\n')
}

export function readWhatsAppBacalhau(text) {
  const raw = String(text || '').trim().replace(/\s+/g, ' ')
  if (!/^(bacalhau|distributed computing)(\b|$)/i.test(raw)) return null
  const rest = raw.replace(/^(bacalhau|distributed computing)\s*/i, '').trim()
  if (/^distributed computing/i.test(raw) && rest && !/^(status|cluster|help|jobs|run)(\b|$)/i.test(rest)) return null
  if (!rest || /^(status|cluster|help)[.!]?$/i.test(rest)) return { action: 'status' }
  if (/^jobs[.!]?$/i.test(rest)) return { action: 'jobs' }
  const run = rest.match(/^run(?:\s+(.+))?$/i)
  if (!run) return { action: 'usage' }
  const body = String(run[1] || '').trim()
  if (!body) return { action: 'run', numbers: [...DEFAULT_NUMBERS] }
  const parts = body.split(/[\s,]+/).filter(Boolean)
  if (!parts.length || parts.length > MAX_NUMBERS || parts.some((part) => !/^[-+]?\d{1,6}$/.test(part))) {
    return { action: 'usage', error: `Send up to ${MAX_NUMBERS} whole numbers, for example Bacalhau run 4,8,15,16,23,42.` }
  }
  return { action: 'run', numbers: parts.map((part) => Number(part)) }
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

export function bacalhauJobSpec({ runId, shard, total, numbers, nodeId = '' }) {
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
          Resources: { CPU: '0.1', Memory: '64mb' },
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
    const start = (name, args) => {
      const dir = path.join(dataDir, name)
      fs.mkdirSync(dir, { recursive: true })
      const child = spawn(bin, [
        'serve',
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
      if (nodes.length >= TASK_COUNT || (nodes.length && i >= 12)) return { base, apiKey }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('Bacalhau did not start in time.')
}

async function listNodes(base, apiKey) {
  const body = await api(base, '/api/v1/orchestrator/nodes', { apiKey })
  return (body?.Nodes || []).map((node) => ({
    id: String(node?.Info?.NodeID || ''),
    type: String(node?.Info?.NodeType || ''),
    status: String(node?.Status || node?.Connection || ''),
    engines: node?.Info?.ComputeNodeInfo?.ExecutionEngines || [],
  })).filter((node) => node.id)
}

function shortId(id) {
  const value = String(id || '')
  const match = value.match(/^([a-z]-)([a-f0-9]{8})/)
  return match ? `${match[1]}${match[2]}` : value
}

async function statusReply(cluster) {
  const [version, nodes] = await Promise.all([
    api(cluster.base, '/api/v1/agent/version', { apiKey: cluster.apiKey }),
    listNodes(cluster.base, cluster.apiKey),
  ])
  const lines = [
    `Bacalhau ${version?.GitVersion || ''} cluster is online.`.replace(/\s+/g, ' '),
    `Compute nodes: ${nodes.length}`,
    ...nodes.slice(0, 5).map((node) => `${shortId(node.id)} ${node.type || 'Compute'}${node.engines.length ? ` · ${node.engines.join(', ')}` : ''}`),
    '',
    'Send Bacalhau run to split a job across distributed tasks.',
  ]
  return lines.join('\n')
}

async function jobsReply(cluster) {
  const body = await api(cluster.base, '/api/v1/orchestrator/jobs?limit=8&reverse=true&labels=pbmp%3Dwhatsapp', { apiKey: cluster.apiKey })
  const items = (body?.Items || []).slice().sort((a, b) => Number(b.CreateTime || 0) - Number(a.CreateTime || 0)).slice(0, 6)
  if (!items.length) return 'No Bacalhau jobs have been run from WhatsApp yet.\nSend Bacalhau run to start one.'
  return [
    'Recent Bacalhau jobs:',
    ...items.map((job) => `${shortId(job.ID)} ${job.Name || ''} ${job?.State?.StateType || ''}`.replace(/\s+/g, ' ').trim()),
  ].join('\n')
}

function readTaskOutput(stdout) {
  const text = String(stdout || '')
  const sum = text.match(/^Sum:\s*(-?\d+)/m)
  const numbers = text.match(/^Numbers:\s*(.*)$/m)
  return {
    sum: sum ? Number(sum[1]) : null,
    numbers: numbers ? numbers[1].trim() : '',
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

async function runReply(cluster, numbers) {
  const shards = splitNumbers(numbers)
  const nodes = await listNodes(cluster.base, cluster.apiKey)
  const runId = randomBytes(4).toString('hex')
  const submitted = []
  for (let index = 0; index < shards.length; index += 1) {
    const nodeId = nodes.length ? nodes[index % nodes.length].id : ''
    const spec = bacalhauJobSpec({ runId, shard: index + 1, total: shards.length, numbers: shards[index], nodeId })
    const created = await api(cluster.base, '/api/v1/orchestrator/jobs', { method: 'PUT', body: spec, apiKey: cluster.apiKey })
    const jobId = String(created?.JobID || '')
    if (!jobId) throw new Error('Bacalhau did not return a job id.')
    submitted.push({ jobId, shard: index + 1, numbers: shards[index] })
  }
  const finished = await Promise.all(submitted.map(async (item) => ({ ...item, ...(await waitForJob(cluster, item.jobId)) })))
  const ok = finished.every((item) => item.state === 'Completed' && item.output.sum != null)
  const total = finished.reduce((sum, item) => sum + (item.output.sum || 0), 0)
  const usedNodes = new Set(finished.map((item) => item.nodeId).filter(Boolean))
  return [
    ok ? 'Bacalhau distributed job completed.' : 'Bacalhau distributed job did not finish.',
    `Tasks: ${finished.length}`,
    `Compute nodes used: ${usedNodes.size}`,
    ...finished.map((item) => [
      `Task ${item.shard}: ${item.numbers.join(', ')}`,
      item.output.sum == null ? item.state : `sum ${item.output.sum}`,
      item.nodeId ? `on ${shortId(item.nodeId)}` : '',
      shortId(item.jobId),
    ].filter(Boolean).join(' · ')),
    ok ? `Total sum: ${total}` : '',
  ].filter(Boolean).join('\n')
}

export async function runWhatsAppBacalhau(text, env = process.env) {
  const command = readWhatsAppBacalhau(text)
  if (!command) return null
  if (command.action === 'usage') return [command.error, bacalhauUsage()].filter(Boolean).join('\n')
  try {
    const cluster = await ensureCluster(env)
    if (command.action === 'jobs') return await jobsReply(cluster)
    if (command.action === 'run') return await runReply(cluster, command.numbers)
    return await statusReply(cluster)
  } catch (error) {
    console.error('WhatsApp Bacalhau call failed', error?.message || error)
    return `Bacalhau could not run this request. ${String(error?.message || error).slice(0, 160)}`
  }
}
