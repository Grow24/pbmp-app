import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

type SessionState = {
  required: boolean
  ok: boolean
}

export function WorkbenchGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState | null>(null)
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let stopped = false
    fetch('/api/workbench/session')
      .then((response) => response.json())
      .then((body) => {
        if (!stopped) setSession({ required: Boolean(body.required), ok: Boolean(body.ok) })
      })
      .catch(() => {
        if (!stopped) setSession({ required: false, ok: true })
      })
    return () => {
      stopped = true
    }
  }, [])

  async function unlock(event: FormEvent) {
    event.preventDefault()
    const presented = key.trim()
    if (!presented || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/workbench/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: presented }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !body.ok) {
        setError(body.error || 'The workbench key did not match.')
        return
      }
      setSession({ required: true, ok: true })
      setKey('')
    } catch {
      setError('The workbench could not check that key.')
    } finally {
      setBusy(false)
    }
  }

  if (!session) {
    return (
      <div className="flex h-full items-center justify-center bg-[#f5f7fa] px-6 text-center">
        <p className="text-sm text-slate-500">Checking workbench access…</p>
      </div>
    )
  }

  if (session.required && !session.ok) {
    return (
      <div className="flex h-full items-center justify-center bg-[#f5f7fa] px-6">
        <form className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(event) => void unlock(event)}>
          <p className="text-sm font-medium text-slate-800">PBMP workbench</p>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            Enter the workbench key to open stored business records.
          </p>
          <input
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="Workbench key"
            className="mt-4 h-9 w-full rounded border border-slate-200 px-2 text-[13px] outline-none focus:border-brand-500"
            autoFocus
          />
          {error ? <p className="mt-2 text-[12px] text-red-700">{error}</p> : null}
          <button type="submit" disabled={busy} className="mt-4 h-9 w-full rounded bg-brand-600 px-3 text-[13px] font-medium text-white disabled:opacity-60">
            Open workbench
          </button>
        </form>
      </div>
    )
  }

  return children
}
