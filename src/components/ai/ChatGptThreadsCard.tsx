import { useEffect, useState } from 'react'

type ImportedThread = { title: string }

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

  useEffect(() => {
    void refresh().catch((err) => {
      setError(err instanceof Error ? err.message : 'ChatGPT threads could not be loaded')
    })
  }, [])

  const onFile = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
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
        ChatGPT does not give PBMP a live login to chatgpt.com history. Export your ChatGPT data, then upload
        {' '}<span className="font-medium text-slate-700">conversations.json</span>. After that, WhatsApp can load a thread by the same title, for example Load thread AI Provider APIs Overview. Images from the export zip are sent with that thread after they are imported.
      </p>
      <label className="mt-2 flex h-8 cursor-pointer items-center rounded border border-slate-200 px-2 text-[12px] text-slate-700">
        <input
          type="file"
          accept="application/json,.json"
          className="hidden"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void onFile(file)
          }}
        />
        {busy ? 'Importing…' : 'Upload conversations.json'}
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
