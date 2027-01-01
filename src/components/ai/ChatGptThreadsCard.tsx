import { useEffect, useState } from 'react'

type ImportedThread = { title: string }

type ImportStatus = {
  state?: string
  phase?: string
  uploaded?: number
  size?: number
  imported?: number
  messages?: number
  assets?: number
  missingAssets?: number
  imageTotal?: number
  error?: string
  finishedAt?: string
}

const CHUNK_SIZE = 8 * 1024 * 1024

function statusText(status: ImportStatus) {
  if (status.state === 'uploading' && status.size) {
    const pct = Math.min(100, Math.round(((status.uploaded || 0) / status.size) * 100))
    return `Uploading ChatGPT zip… ${pct}%`
  }
  if (status.state === 'importing' && status.phase === 'conversations') {
    return `Importing conversations… ${status.imported || 0} threads`
  }
  if (status.state === 'importing' && status.phase === 'images') {
    return `Importing images… ${status.assets || 0}/${status.imageTotal || 0}`
  }
  if (status.state === 'done') {
    return `Imported ${status.imported || 0} ChatGPT threads and ${status.assets || 0} images.`
  }
  return ''
}

export function ChatGptThreadsCard() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [threads, setThreads] = useState<ImportedThread[]>([])

  const refresh = async () => {
    const response = await fetch('/api/chatgpt/threads')
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'ChatGPT threads could not be loaded')
    setThreads(Array.isArray(body.threads) ? body.threads : [])
  }

  const readImportStatus = async () => {
    const response = await fetch('/api/chatgpt/import-status')
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'ChatGPT import status could not be loaded')
    return body as ImportStatus
  }

  useEffect(() => {
    void refresh().catch((err) => {
      setError(err instanceof Error ? err.message : 'ChatGPT threads could not be loaded')
    })
    let lastFinished = ''
    const timer = window.setInterval(() => {
      void readImportStatus()
        .then((current) => {
          if (current.state === 'done' && current.finishedAt && current.finishedAt !== lastFinished) {
            lastFinished = current.finishedAt
            return refresh()
          }
          return undefined
        })
        .catch(() => {})
    }, 4000)
    return () => window.clearInterval(timer)
  }, [])

  const waitForImport = async () => {
    for (;;) {
      const current = await readImportStatus()
      const text = statusText(current)
      if (text) setStatus(text)
      if (current.state === 'done') {
        await refresh()
        return
      }
      if (current.state === 'error') {
        throw new Error(current.error || 'ChatGPT export zip could not be imported')
      }
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }

  const uploadZip = async (file: File) => {
    const startResponse = await fetch('/api/chatgpt/zip/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: file.name, size: file.size }),
    })
    const startBody = await startResponse.json().catch(() => ({}))
    if (!startResponse.ok || startBody.ok === false) {
      throw new Error(startBody.error || 'ChatGPT zip upload could not start')
    }
    const uploadId = String(startBody.uploadId || '')
    const chunkSize = Number(startBody.chunkSize) || CHUNK_SIZE
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      const chunk = file.slice(offset, offset + chunkSize)
      const chunkResponse = await fetch(`/api/chatgpt/zip/${uploadId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Upload-Offset': String(offset),
        },
        body: chunk,
      })
      const chunkBody = await chunkResponse.json().catch(() => ({}))
      if (!chunkResponse.ok || chunkBody.ok === false) {
        throw new Error(chunkBody.error || 'ChatGPT zip chunk could not be stored')
      }
      const pct = Math.min(100, Math.round(((offset + chunk.size) / file.size) * 100))
      setStatus(`Uploading ChatGPT zip… ${pct}%`)
    }
    const finishResponse = await fetch(`/api/chatgpt/zip/${uploadId}/finish`, { method: 'POST' })
    const finishBody = await finishResponse.json().catch(() => ({}))
    if (!finishResponse.ok || finishBody.ok === false) {
      throw new Error(finishBody.error || 'ChatGPT export zip could not be imported')
    }
    await waitForImport()
  }

  const onFile = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (file.name.toLowerCase().endsWith('.zip')) {
        await uploadZip(file)
        return
      }
      const text = await file.text()
      const payload = JSON.parse(text)
      const response = await fetch('/api/chatgpt/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || 'ChatGPT export could not be imported')
      }
      setStatus(`Imported ${body.imported || 0} ChatGPT threads.`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ChatGPT export could not be imported')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[12px] font-medium text-slate-800">ChatGPT account threads</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
        ChatGPT does not give PBMP a live login to chatgpt.com history. Export your ChatGPT data, download the zip,
        then upload that zip here. PBMP imports the conversation JSON and images automatically. After that, WhatsApp
        can load a thread by the same title, for example Load thread AI Provider APIs Overview.
      </p>
      <label className="mt-2 flex h-8 cursor-pointer items-center rounded border border-slate-200 px-2 text-[12px] text-slate-700">
        <input
          type="file"
          accept="application/zip,.zip,application/json,.json"
          className="hidden"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void onFile(file)
          }}
        />
        {busy ? 'Importing…' : 'Upload ChatGPT export zip'}
      </label>
      {error ? <p className="mt-2 text-[12px] text-red-700">{error}</p> : null}
      {status ? <p className="mt-2 text-[12px] text-slate-700">{status}</p> : null}
      {threads.length ? (
        <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
          Imported: {threads.slice(0, 8).map((thread) => thread.title).join(', ')}
          {threads.length > 8 ? ` +${threads.length - 8} more` : ''}
        </p>
      ) : (
        <p className="mt-2 text-[12px] text-slate-500">No ChatGPT threads are imported yet.</p>
      )}
    </div>
  )
}
