/** WhatsApp entry point for the PBMP Execution Manager. */

import { shortExecutionId } from './execution-bacalhau.js'
import { executionStatus, listExecutionJobs, submitExecution } from './execution-manager.js'

const DEFAULT_NUMBERS = [4, 8, 15, 16, 23, 42]
const MAX_NUMBERS = 30

export function bacalhauUsage() {
  return [
    'PBMP Execution Manager is ready.',
    'Bacalhau - show the execution manager and compute nodes',
    'Bacalhau run - split numbers across Bacalhau compute nodes',
    'Bacalhau run 4,8,15,16,23,42 - split your own numbers',
    'Bacalhau local 4,8,15 - run on this machine and keep the data here',
    'Bacalhau gpu 4,8,15 - require a GPU-capable compute node',
    'Bacalhau auto 4,8,15 - let PBMP choose local or distributed',
    'Bacalhau compare - compare the sample revenue with its target',
    'Bacalhau compare 4200000/5000000 - compare your own revenue and target pairs',
    'Bacalhau compare local 4200000/5000000 - keep that comparison on this machine',
    'Bacalhau jobs - list recent execution jobs',
  ].join('\n')
}

const DEFAULT_COMPARE = { revenues: [4200000], targets: [5000000] }

function readPairs(body) {
  const raw = String(body || '').trim()
  if (!raw) return { ...DEFAULT_COMPARE, revenues: [...DEFAULT_COMPARE.revenues], targets: [...DEFAULT_COMPARE.targets] }
  const parts = raw.split(/[\s,]+/).filter(Boolean)
  if (!parts.length || parts.length > MAX_NUMBERS) {
    return { error: `Send up to ${MAX_NUMBERS} revenue/target pairs, for example Bacalhau compare 4200000/5000000.` }
  }
  const revenues = []
  const targets = []
  for (const part of parts) {
    const match = part.match(/^([-+]?\d{1,9})\/([-+]?\d{1,9})$/)
    if (!match) {
      return { error: 'Send each pair as revenue/target, for example Bacalhau compare 4200000/5000000.' }
    }
    revenues.push(Number(match[1]))
    targets.push(Number(match[2]))
  }
  return { revenues, targets }
}

function readNumbers(body) {
  const parts = String(body || '').split(/[\s,]+/).filter(Boolean)
  if (!parts.length) return { numbers: [...DEFAULT_NUMBERS] }
  if (parts.length > MAX_NUMBERS || parts.some((part) => !/^[-+]?\d{1,6}$/.test(part))) {
    return { error: `Send up to ${MAX_NUMBERS} whole numbers, for example Bacalhau run 4,8,15,16,23,42.` }
  }
  return { numbers: parts.map((part) => Number(part)) }
}

export function readWhatsAppBacalhau(text) {
  const raw = String(text || '').trim().replace(/\s+/g, ' ')
  if (!/^(bacalhau|distributed computing|execute)(\b|$)/i.test(raw)) return null
  const rest = raw.replace(/^(bacalhau|distributed computing|execute)\s*/i, '').trim()
  if (/^(distributed computing|execute)/i.test(raw) && rest && !/^(status|cluster|help|jobs|run|local|gpu|auto|hybrid|compare)(\b|$)/i.test(rest)) return null
  if (!rest || /^(status|cluster|help)[.!]?$/i.test(rest)) return { action: 'status' }
  if (/^jobs[.!]?$/i.test(rest)) return { action: 'jobs' }
  const compare = rest.match(/^compare(?:\s+(local))?(?:\s+(.+))?$/i)
  if (compare) {
    const parsed = readPairs(compare[2])
    if (parsed.error) return { action: 'usage', error: parsed.error }
    if (compare[1]) {
      return { action: 'compare', mode: 'local-only', dataLocation: 'local', requireGpu: false, revenues: parsed.revenues, targets: parsed.targets }
    }
    return { action: 'compare', mode: 'auto', dataLocation: 'any', requireGpu: false, revenues: parsed.revenues, targets: parsed.targets }
  }
  const run = rest.match(/^(run|local|gpu|auto|hybrid)(?:\s+(.+))?$/i)
  if (!run) return { action: 'usage' }
  const kind = run[1].toLowerCase()
  const parsed = readNumbers(run[2])
  if (parsed.error) return { action: 'usage', error: parsed.error }
  if (kind === 'local') return { action: 'run', mode: 'local-only', dataLocation: 'local', requireGpu: false, numbers: parsed.numbers }
  if (kind === 'gpu') return { action: 'run', mode: 'distributed-private', dataLocation: 'any', requireGpu: true, numbers: parsed.numbers }
  if (kind === 'auto') return { action: 'run', mode: 'auto', dataLocation: 'any', requireGpu: false, numbers: parsed.numbers }
  if (kind === 'hybrid') return { action: 'run', mode: 'distributed-hybrid', dataLocation: 'any', requireGpu: false, allowCloud: true, numbers: parsed.numbers }
  return { action: 'run', mode: 'distributed-private', dataLocation: 'any', requireGpu: false, numbers: parsed.numbers }
}

function nodeLine(node) {
  return [
    shortExecutionId(node.id),
    node.location,
    node.provider,
    node.gpu ? `GPU ${node.gpu.name}` : 'CPU',
  ].filter(Boolean).join(' · ')
}

async function statusReply(env) {
  const status = await executionStatus(env)
  const nodes = status.bacalhau?.nodes || []
  return [
    'PBMP Execution Manager is online.',
    `Local executor: ${status.local.available ? 'ready' : 'unavailable'} · ${status.local.location} · ${status.local.gpu ? `GPU ${status.local.gpu.name}` : 'CPU'}`,
    status.bacalhau?.available
      ? `Bacalhau ${status.bacalhau.version || ''} adapter: ${nodes.length} compute nodes`.replace(/\s+/g, ' ')
      : 'Bacalhau adapter: unavailable',
    ...nodes.slice(0, 6).map(nodeLine),
    '',
    'Bacalhau run uses Bacalhau. Bacalhau local keeps the work on this machine.',
  ].join('\n')
}

function usageLine(job) {
  const usage = job.usage
  if (!usage) return ''
  const cost = usage.cost == null ? 'cost not priced' : `estimated cost ${usage.cost}`
  return `Usage: ${usage.cpu.allocatedCores} CPU cores · ${usage.cpu.durationMs} ms · ${usage.memory.allocatedMb} MB · network ${usage.network.bytes} bytes · ${cost}`
}

export function executionReply(result) {
  const job = result.job
  if (!job) return `PBMP could not run this request. ${result.error || ''}`.trim()
  if (job.status === 'rejected') return `PBMP Execution Manager rejected this request.\n${job.reason}`
  const backend = job.strategy === 'local' ? 'Local executor' : 'Bacalhau'
  const nodes = new Set((job.tasks || []).map((task) => task.nodeId).filter(Boolean))
  return [
    job.status === 'completed' ? `${backend} job completed.` : `${backend} job did not finish.`,
    `Execution: ${job.id}`,
    `Mode: ${job.mode}`,
    `Data: ${job.dataLocation === 'local' ? 'kept on this machine' : 'allowed on eligible compute nodes'}`,
    `Tasks: ${job.tasks.length}`,
    `Compute nodes used: ${nodes.size}`,
    ...job.tasks.map((task) => [
      job.workload === 'sales_compare'
        ? `Task ${task.shard}: revenue ${(task.revenues || []).join(', ')} / target ${(task.targets || []).join(', ')}`
        : `Task ${task.shard}: ${(task.numbers || []).join(', ')}`,
      job.workload === 'sales_compare'
        ? (task.revenue == null ? task.state : `revenue ${task.revenue} · target ${task.target} · variance ${task.variance}`)
        : (task.sum == null ? task.state : `sum ${task.sum}`),
      `on ${shortExecutionId(task.nodeId)}`,
      task.jobId ? shortExecutionId(task.jobId) : '',
      task.attempts > 1 ? `retried ${task.attempts - 1}` : '',
    ].filter(Boolean).join(' · ')),
    job.result?.sum != null ? `Total sum: ${job.result.sum}` : '',
    job.result?.revenue != null
      ? `Revenue ${job.result.revenue} · Target ${job.result.target} · Variance ${job.result.variance} · Shortfall ${job.result.shortfall}`
      : '',
    job.requireGpu ? 'Placement: GPU-capable nodes. This approved workload still runs on CPU.' : '',
    usageLine(job),
  ].filter(Boolean).join('\n')
}

async function jobsReply(pool) {
  const jobs = await listExecutionJobs(pool, 6)
  if (!jobs.length) return 'No execution jobs have been run yet.\nSend Bacalhau run to start one.'
  return [
    'Recent PBMP execution jobs:',
    ...jobs.map((job) => `${job.id} ${job.strategy} ${job.mode} ${job.status}`),
  ].join('\n')
}

export async function runWhatsAppBacalhau(text, env = process.env, context = {}) {
  const command = readWhatsAppBacalhau(text)
  if (!command) return null
  if (command.action === 'usage') return [command.error, bacalhauUsage()].filter(Boolean).join('\n')
  try {
    if (command.action === 'jobs') return await jobsReply(context.pool)
    if (command.action === 'run' || command.action === 'compare') {
      const result = await submitExecution({
        workload: command.action === 'compare' ? 'sales_compare' : 'sum',
        mode: command.mode,
        dataLocation: command.dataLocation,
        requireGpu: command.requireGpu,
        allowCloud: Boolean(command.allowCloud),
        numbers: command.numbers,
        revenues: command.revenues,
        targets: command.targets,
        requester: context.sender || 'whatsapp',
        application: 'whatsapp',
      }, { pool: context.pool, env })
      return executionReply(result)
    }
    return await statusReply(env)
  } catch (error) {
    console.error('WhatsApp execution call failed', error?.message || error)
    return `PBMP could not run this request. ${String(error?.message || error).slice(0, 160)}`
  }
}
