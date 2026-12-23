/** Direct PBMP execution on this machine. It does not use Bacalhau. */

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { readTaskOutput } from './execution-bacalhau.js'

const exec = promisify(execFile)
const WORKER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bacalhau', 'main.wasm')

let compiled = null
let gpuCache = null

async function workerModule() {
  if (!compiled) compiled = await WebAssembly.compile(fs.readFileSync(WORKER_PATH))
  return compiled
}

export async function localGpu() {
  if (gpuCache) return gpuCache
  try {
    const { stdout } = await exec('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { timeout: 2000 })
    const name = String(stdout || '').split('\n').map((line) => line.trim()).find(Boolean)
    gpuCache = name ? { name, count: String(stdout).trim().split('\n').length } : null
  } catch {
    gpuCache = null
  }
  return gpuCache
}

export async function inspectLocal(env = process.env) {
  return {
    available: fs.existsSync(WORKER_PATH),
    id: 'local',
    location: String(env.PBMP_EXECUTION_LOCATION || 'pbmp-server'),
    provider: String(env.PBMP_EXECUTION_PROVIDER || 'private'),
    cpu: os.cpus().length,
    memoryMb: Math.round(os.totalmem() / (1024 * 1024)),
    gpu: await localGpu(),
  }
}

function runWorker(module, env) {
  const entries = Object.entries(env).map(([key, value]) => Buffer.from(`${key}=${value}\0`))
  const chunks = []
  let memory = null
  const view = () => new DataView(memory.buffer)
  const imports = {
    wasi_snapshot_preview1: {
      environ_sizes_get(countPtr, sizePtr) {
        view().setUint32(countPtr, entries.length, true)
        view().setUint32(sizePtr, entries.reduce((sum, item) => sum + item.length, 0), true)
        return 0
      },
      environ_get(environPtr, bufPtr) {
        const bytes = new Uint8Array(memory.buffer)
        let cursor = bufPtr
        entries.forEach((item, index) => {
          view().setUint32(environPtr + index * 4, cursor, true)
          bytes.set(item, cursor)
          cursor += item.length
        })
        return 0
      },
      fd_write(fd, iovs, iovsLen, writtenPtr) {
        const bytes = new Uint8Array(memory.buffer)
        let written = 0
        for (let index = 0; index < iovsLen; index += 1) {
          const ptr = view().getUint32(iovs + index * 8, true)
          const len = view().getUint32(iovs + index * 8 + 4, true)
          if (fd === 1 || fd === 2) chunks.push(Buffer.from(bytes.slice(ptr, ptr + len)))
          written += len
        }
        view().setUint32(writtenPtr, written, true)
        return 0
      },
    },
  }
  const instance = new WebAssembly.Instance(module, imports)
  memory = instance.exports.memory
  instance.exports._start()
  return Buffer.concat(chunks).toString('utf8')
}

export async function runLocalSum({ numbers }, env = process.env) {
  const started = Date.now()
  const local = await inspectLocal(env)
  const module = await workerModule()
  const stdout = runWorker(module, {
    PBMP_SHARD: '1/1',
    PBMP_NUMBERS: numbers.join(','),
  })
  const output = readTaskOutput(stdout)
  return {
    tasks: [
      {
        shard: 1,
        numbers,
        jobId: '',
        nodeId: 'local',
        location: local.location,
        provider: local.provider,
        gpu: local.gpu,
        state: output.sum == null ? 'Failed' : 'Completed',
        sum: output.sum,
        attempts: 1,
        durationMs: Date.now() - started,
        networkBytes: 0,
      },
    ],
  }
}
