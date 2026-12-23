/** PBMP Execution Manager. Applications ask this layer to run approved work. */

import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectBacalhau, runBacalhauCompare, runBacalhauSum } from './execution-bacalhau.js'
import { inspectLocal, runLocalCompare, runLocalSum } from './execution-local.js'

const WORKER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bacalhau', 'main.wasm')
const COMPARE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bacalhau', 'compare.wasm')
const MAX_NUMBERS = 30
const MAX_ACTIVE = 4
const memoryJobs = []
let active = 0

export const EXECUTION_MODES = ['local-only', 'distributed-private', 'distributed-hybrid', 'auto']
export const APPROVED_WORKLOADS = ['sum', 'sales_compare']

export const BACALHAU_CAPABILITIES = [
  ['F1', 'Job Definition & Submission', 'YAML/JSON, REST API, CLI'],
  ['F2', 'Node & Resource Management', 'Go resource-management modules and node services'],
  ['F3', 'Job Scheduling & Placement', 'Go scheduling logic, constraints and node metadata'],
  ['F4', 'Execution Management', 'Bacalhau Compute Node, Docker/WASM'],
  ['F5', 'Input Data Management', 'Storage-provider interfaces, S3, HTTP, local mounts, IPFS'],
  ['F6', 'Result Management', 'Publisher interfaces, local/S3/IPFS publishers'],
  ['F7', 'Job Lifecycle & Recovery', 'State-management modules, event records, persistent stores'],
  ['F8', 'Distributed Communication', 'NATS and Bacalhau transport protocols'],
  ['F9', 'Security & Access Control', 'Authentication/authorization modules, TLS and runtime controls'],
  ['F10', 'Monitoring & Diagnostics', 'Logs, telemetry, metrics and Web UI'],
  ['F11', 'Administration & Integration', 'CLI, REST API, Python SDK, Web UI, configuration mechanisms'],
].map(([id, capability, technology]) => ({ id, capability, technology }))

export const BACALHAU_TECHNOLOGIES = [
  ['T1', 'Core software', 'Go'],
  ['T2', 'Executable and deployment', 'Bacalhau single binary'],
  ['T3', 'Job specifications', 'YAML / JSON'],
  ['T4', 'External interfaces', 'REST/HTTP API, CLI, Python SDK'],
  ['T5', 'Messaging', 'NATS'],
  ['T6', 'Scheduling and coordination', 'Bacalhau Go scheduling modules'],
  ['T7', 'Execution runtime', 'Docker, WebAssembly'],
  ['T8', 'Input/output storage', 'Local filesystem, S3-compatible storage, HTTP(S), IPFS'],
  ['T9', 'State persistence', 'BoltDB-based stores'],
  ['T10', 'Security', 'Authentication, authorization, TLS'],
  ['T11', 'Observability', 'OpenTelemetry-compatible instrumentation, metrics and logs'],
  ['T12', 'Graphical interface', 'Next.js-based Web UI'],
].map(([id, block, technology]) => ({ id, block, technology }))

const FORBIDDEN_FIELDS = ['image', 'command', 'commands', 'entrypoint', 'source', 'code', 'script', 'docker', 'mounts', 'volumes']

export function validateExecutionRequest(input = {}) {
  const body = input && typeof input === 'object' ? input : {}
  const forbidden = FORBIDDEN_FIELDS.filter((key) => body[key] != null)
  if (forbidden.length) {
    return { ok: false, error: `PBMP only runs approved workloads. ${forbidden.join(', ')} is not accepted.` }
  }
  const workload = String(body.workload || 'sum').trim().toLowerCase()
  if (!APPROVED_WORKLOADS.includes(workload)) {
    return { ok: false, error: `The workload ${workload} is not approved. Approved workloads: ${APPROVED_WORKLOADS.join(', ')}.` }
  }
  const mode = String(body.mode || 'auto').trim().toLowerCase()
  if (!EXECUTION_MODES.includes(mode)) {
    return { ok: false, error: `Mode must be one of ${EXECUTION_MODES.join(', ')}.` }
  }
  const dataLocation = String(body.dataLocation || (mode === 'local-only' ? 'local' : 'any')).trim().toLowerCase()
  if (!['local', 'any'].includes(dataLocation)) {
    return { ok: false, error: 'dataLocation must be local or any.' }
  }
  const base = {
    workload,
    mode,
    dataLocation,
    requireGpu: Boolean(body.requireGpu),
    allowCloud: mode === 'distributed-hybrid' && Boolean(body.allowCloud),
    requester: String(body.requester || 'pbmp').slice(0, 80),
    application: String(body.application || 'pbmp').slice(0, 40),
  }
  if (workload === 'sales_compare') {
    const revenues = Array.isArray(body.revenues) ? body.revenues : []
    const targets = Array.isArray(body.targets) ? body.targets : []
    if (!revenues.length || revenues.length !== targets.length || revenues.length > MAX_NUMBERS) {
      return { ok: false, error: `Send 1 to ${MAX_NUMBERS} revenue and target pairs.` }
    }
    if ([...revenues, ...targets].some((value) => !Number.isInteger(value) || Math.abs(value) > 999999999)) {
      return { ok: false, error: 'Revenue and target values must be whole numbers.' }
    }
    return {
      ok: true,
      request: {
        ...base,
        revenues: revenues.map(Number),
        targets: targets.map(Number),
        numbers: revenues.map(Number),
      },
    }
  }
  const numbers = Array.isArray(body.numbers) ? body.numbers : []
  if (!numbers.length || numbers.length > MAX_NUMBERS || numbers.some((value) => !Number.isInteger(value) || Math.abs(value) > 999999)) {
    return { ok: false, error: `Send 1 to ${MAX_NUMBERS} whole numbers.` }
  }
  return {
    ok: true,
    request: {
      ...base,
      numbers: numbers.map(Number),
    },
  }
}

export function eligibleBacalhauNodes(nodes, request) {
  return (nodes || []).filter((node) => {
    if (node.provider === 'cloud' && !request.allowCloud) return false
    if (request.mode === 'distributed-private' && node.provider === 'cloud') return false
    if (request.requireGpu && !node.gpu) return false
    return true
  })
}

export function chooseExecution(request, inventory) {
  const local = inventory.local || { available: false }
  const distributed = eligibleBacalhauNodes(inventory.bacalhau?.nodes || [], request)

  if (request.dataLocation === 'local' || request.mode === 'local-only') {
    if (!local.available) return { ok: false, error: 'The local executor is unavailable. The data stays on this machine.' }
    if (request.requireGpu && !local.gpu) return { ok: false, error: 'A local GPU is required, and this machine has none. The data was not moved.' }
    return { ok: true, strategy: 'local', reason: 'The request keeps the data on this machine.' }
  }

  if (request.mode === 'distributed-private' || request.mode === 'distributed-hybrid') {
    if (!distributed.length) {
      const why = request.requireGpu ? 'No eligible GPU compute node is available.' : 'No eligible Bacalhau compute node is available.'
      return { ok: false, error: `${why} PBMP did not move the job to another strategy.` }
    }
    return { ok: true, strategy: 'bacalhau', nodes: distributed, reason: 'The request asked for distributed execution.' }
  }

  if (request.requireGpu && local.available && local.gpu) {
    return { ok: true, strategy: 'local', reason: 'A local GPU is available.' }
  }
  if (distributed.length >= 2) {
    return { ok: true, strategy: 'bacalhau', nodes: distributed, reason: 'Several eligible compute nodes are available.' }
  }
  if (request.requireGpu && distributed.length) {
    return { ok: true, strategy: 'bacalhau', nodes: distributed, reason: 'An eligible GPU compute node is available.' }
  }
  if (request.requireGpu) {
    return { ok: false, error: 'A GPU is required, and no eligible GPU is available.' }
  }
  if (local.available) return { ok: true, strategy: 'local', reason: 'Local execution is enough for this request.' }
  if (distributed.length) return { ok: true, strategy: 'bacalhau', nodes: distributed, reason: 'The local executor is unavailable.' }
  return { ok: false, error: 'No execution backend is available.' }
}

async function inventoryFor(request, env) {
  const local = await inspectLocal(env)
  if (request.dataLocation === 'local' || request.mode === 'local-only') {
    return { local, bacalhau: { available: false, nodes: [] } }
  }
  try {
    const bacalhau = await inspectBacalhau(env)
    return { local, bacalhau }
  } catch (error) {
    return { local, bacalhau: { available: false, nodes: [], error: error?.message || String(error) } }
  }
}

function workerBytes(workload = 'sum') {
  try {
    return fs.statSync(workload === 'sales_compare' ? COMPARE_PATH : WORKER_PATH).size
  } catch {
    return 0
  }
}

export function meterExecution(record, env = process.env) {
  const tasks = record.tasks || []
  const durationMs = tasks.reduce((max, task) => Math.max(max, task.durationMs || 0), 0)
  const coresPerTask = record.strategy === 'local' ? 1 : 0.1
  const cpuCoreSeconds = tasks.reduce((sum, task) => sum + coresPerTask * ((task.durationMs || 0) / 1000), 0)
  const gpuTasks = record.requireGpu ? tasks.filter((task) => task.gpu) : []
  const inputBytes = record.workload === 'sales_compare'
    ? Buffer.byteLength(`${(record.revenues || []).join(',')}|${(record.targets || []).join(',')}`)
    : Buffer.byteLength((record.numbers || []).join(','))
  const rate = Number(env.PBMP_EXECUTION_CPU_HOUR_COST || 0)
  return {
    cpu: { allocatedCores: Number((coresPerTask * tasks.length).toFixed(2)), coreSeconds: Number(cpuCoreSeconds.toFixed(4)), durationMs },
    gpu: {
      allocated: gpuTasks.length > 0,
      type: gpuTasks[0]?.gpu?.name || null,
      note: record.requireGpu ? 'Placed on a GPU-capable node. The approved workload itself runs on CPU.' : 'Not requested.',
    },
    memory: { allocatedMb: (record.strategy === 'local' ? 16 : 64) * tasks.length },
    storage: { bytes: workerBytes(record.workload) + inputBytes },
    network: { bytes: tasks.reduce((sum, task) => sum + (task.networkBytes || 0), 0) },
    ai: { tokens: 0 },
    cost: rate > 0 ? Number(((cpuCoreSeconds / 3600) * rate).toFixed(6)) : null,
  }
}

async function saveRecord(pool, record) {
  memoryJobs.unshift(record)
  memoryJobs.splice(50)
  if (!pool) return
  try {
    await pool.query(
      `INSERT INTO pbmp_execution_jobs
        (job_id, requester, application, workload, mode, strategy, status, record_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [record.id, record.requester, record.application, record.workload, record.mode, record.strategy, record.status, JSON.stringify(record)],
    )
  } catch (error) {
    console.error('PBMP execution record could not be stored', error?.message || error)
  }
}

function parseRecord(value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export async function listExecutionJobs(pool, limit = 8) {
  if (pool) {
    try {
      const size = Math.max(1, Math.min(50, Number(limit) || 8))
      const [rows] = await pool.query(`SELECT record_json FROM pbmp_execution_jobs ORDER BY created_at DESC, job_id DESC LIMIT ${size}`)
      const records = rows.map((row) => parseRecord(row.record_json)).filter(Boolean)
      if (records.length) return records
    } catch (error) {
      console.error('PBMP execution records could not be read', error?.message || error)
    }
  }
  return memoryJobs.slice(0, limit)
}

export async function getExecutionJob(pool, id) {
  const found = memoryJobs.find((job) => job.id === id)
  if (found) return found
  if (!pool) return null
  const [rows] = await pool.query('SELECT record_json FROM pbmp_execution_jobs WHERE job_id = ? LIMIT 1', [id])
  return parseRecord(rows[0]?.record_json)
}

export async function executionStatus(env = process.env) {
  const local = await inspectLocal(env)
  let bacalhau
  try {
    bacalhau = await inspectBacalhau(env)
  } catch (error) {
    bacalhau = { available: false, nodes: [], error: error?.message || String(error) }
  }
  return {
    manager: 'PBMP Execution Manager',
    modes: EXECUTION_MODES,
    workloads: APPROVED_WORKLOADS,
    local,
    bacalhau,
  }
}

export async function submitExecution(input, { pool = null, env = process.env } = {}) {
  const checked = validateExecutionRequest(input)
  if (!checked.ok) return checked
  if (active >= MAX_ACTIVE) return { ok: false, error: 'PBMP is already running several execution jobs. Try again shortly.' }
  active += 1
  const request = checked.request
  const id = `ex-${randomBytes(6).toString('hex')}`
  const started = Date.now()
  try {
    const inventory = await inventoryFor(request, env)
    const decision = chooseExecution(request, inventory)
    if (!decision.ok) {
      const rejected = {
        id,
        requester: request.requester,
        application: request.application,
        workload: request.workload,
        mode: request.mode,
        dataLocation: request.dataLocation,
        requireGpu: request.requireGpu,
        strategy: 'none',
        status: 'rejected',
        reason: decision.error,
        numbers: request.numbers,
        tasks: [],
        createdAt: new Date().toISOString(),
      }
      await saveRecord(pool, rejected)
      return { ok: false, error: decision.error, job: rejected }
    }
    const executed = request.workload === 'sales_compare'
      ? (decision.strategy === 'local'
        ? await runLocalCompare({ revenues: request.revenues, targets: request.targets }, env)
        : await runBacalhauCompare({ revenues: request.revenues, targets: request.targets, nodes: decision.nodes, gpu: request.requireGpu }, env))
      : (decision.strategy === 'local'
        ? await runLocalSum({ numbers: request.numbers }, env)
        : await runBacalhauSum({ numbers: request.numbers, nodes: decision.nodes, gpu: request.requireGpu }, env))
    const ok = request.workload === 'sales_compare'
      ? executed.tasks.every((task) => task.state === 'Completed' && task.revenue != null)
      : executed.tasks.every((task) => task.state === 'Completed' && task.sum != null)
    const revenue = ok && request.workload === 'sales_compare' ? executed.tasks.reduce((sum, task) => sum + task.revenue, 0) : null
    const target = ok && request.workload === 'sales_compare' ? executed.tasks.reduce((sum, task) => sum + task.target, 0) : null
    const variance = revenue == null || target == null ? null : revenue - target
    const record = {
      id,
      requester: request.requester,
      application: request.application,
      workload: request.workload,
      mode: request.mode,
      dataLocation: request.dataLocation,
      requireGpu: request.requireGpu,
      strategy: decision.strategy,
      reason: decision.reason,
      status: ok ? 'completed' : 'failed',
      numbers: request.numbers,
      revenues: request.revenues,
      targets: request.targets,
      result: !ok ? null : request.workload === 'sales_compare'
        ? {
          revenue,
          target,
          variance,
          shortfall: variance < 0 ? Math.abs(variance) : 0,
          achievement_pct: target > 0 ? Math.round((revenue / target) * 1000) / 10 : null,
        }
        : { sum: executed.tasks.reduce((sum, task) => sum + task.sum, 0) },
      tasks: executed.tasks,
      durationMs: Date.now() - started,
      createdAt: new Date().toISOString(),
    }
    record.usage = meterExecution(record, env)
    await saveRecord(pool, record)
    return { ok, job: record, ...(ok ? {} : { error: 'The execution did not finish.' }) }
  } catch (error) {
    return { ok: false, error: error?.message || String(error) }
  } finally {
    active -= 1
  }
}

function authorized(req, env) {
  const token = String(env.PBMP_EXECUTION_TOKEN || '').trim()
  if (!token) return true
  const header = String(req.get('authorization') || '')
  return header === `Bearer ${token}`
}

export function registerExecutionRoutes(app, pool, env = process.env) {
  const guard = (req, res, next) => {
    if (authorized(req, env)) return next()
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }
  app.get('/api/execution', guard, async (_req, res) => {
    res.json({
      ok: true,
      ...(await executionStatus(env)),
      capabilities: BACALHAU_CAPABILITIES,
      technologies: BACALHAU_TECHNOLOGIES,
    })
  })
  app.get('/api/execution/jobs', guard, async (_req, res) => {
    res.json({ ok: true, jobs: await listExecutionJobs(pool, 20) })
  })
  app.get('/api/execution/jobs/:id', guard, async (req, res) => {
    const job = await getExecutionJob(pool, String(req.params.id || ''))
    if (!job) return res.status(404).json({ ok: false, error: 'not_found' })
    res.json({ ok: true, job })
  })
  app.post('/api/execution/jobs', guard, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const result = await submitExecution({ ...body, application: body.application || 'api' }, { pool, env })
    if (!result.job && !result.ok) return res.status(400).json(result)
    return res.status(result.ok ? 200 : 409).json(result)
  })
}
