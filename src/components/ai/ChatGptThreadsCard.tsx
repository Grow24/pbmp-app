import { useEffect, useRef, useState } from 'react'
import { useAi } from '../../context/AiContext'

type ImportedThread = { id: string; title: string }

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
  const { conversation, openChatGptThread } = useAi()
  const [busy, setBusy] = useState(false)
  const [openingId, setOpeningId] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [threads, setThreads] = useState<ImportedThread[]>([])
  const queryRef = useRef(query)
  queryRef.current = query

  const refresh = async (search = query) => {
    const params = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''
    const response = await fetch(`/api/chatgpt/threads${params}`)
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
    void refresh('').catch((err) => {
      setError(err instanceof Error ? err.message : 'ChatGPT threads could not be loaded')
    })
    let lastFinished = ''
    const timer = window.setInterval(() => {
      void readImportStatus()
        .then((current) => {
          if (current.state === 'done' && current.finishedAt && current.finishedAt !== lastFinished) {
            lastFinished = current.finishedAt
            return refresh(queryRef.current)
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
        await refresh(query)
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
      await refresh(query)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ChatGPT export could not be imported')
    } finally {
      setBusy(false)
    }
  }

  const openThread = async (thread: ImportedThread) => {
    if (busy || openingId) return
    setOpeningId(thread.id)
    setError('')
    try {
      await openChatGptThread(thread.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ChatGPT thread could not be opened')
    } finally {
      setOpeningId('')
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[12px] font-medium text-slate-800">ChatGPT account threads</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
        ChatGPT does not give PBMP a live login to chatgpt.com history. Export your ChatGPT data, download the zip,
        then upload that zip here. Click a thread to open its saved conversation, then add a new prompt. The reply follows that thread.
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
      <input
        value={query}
        onChange={(event) => {
          const next = event.target.value
          setQuery(next)
          void refresh(next).catch((err) => {
            setError(err instanceof Error ? err.message : 'ChatGPT threads could not be loaded')
          })
        }}
        placeholder="Search imported threads"
        className="mt-2 h-8 w-full rounded border border-slate-200 px-2 text-[12px] outline-none focus:border-brand-500"
      />
      {error ? <p className="mt-2 text-[12px] text-red-700">{error}</p> : null}
      {status ? <p className="mt-2 text-[12px] text-slate-700">{status}</p> : null}
      {threads.length ? (
        <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
          {threads.map((thread) => {
            const selected = conversation?.chatgptThreadId === thread.id
            return (
              <button
                key={thread.id}
                type="button"
                disabled={Boolean(openingId)}
                onClick={() => void openThread(thread)}
                className={`block w-full rounded border px-2 py-1.5 text-left text-[12px] ${
                  selected ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {openingId === thread.id ? 'Opening…' : thread.title}
              </button>
            )
          })}
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-slate-500">No ChatGPT threads are imported yet.</p>
      )}
    </div>
  )
}
