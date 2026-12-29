import { useState } from 'react'

export function DealAnalyzerCard() {
  const [subject, setSubject] = useState('Benton')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reply, setReply] = useState('')

  const analyze = async () => {
    const next = subject.trim()
    if (!next || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/zoho/deal-analyzer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: next }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || body.response || 'Deal Analyzer could not run')
      }
      setReply(String(body.response || ''))
    } catch (err) {
      setReply('')
      setError(err instanceof Error ? err.message : 'Deal Analyzer could not run')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[12px] font-medium text-slate-800">Zoho Deal Analyzer</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
        Type a deal name or Deal ID. The same Zoho agent used on WhatsApp reads the CRM deal and returns the score and next action.
      </p>
      <div className="mt-2 flex gap-2">
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="Benton or Deal ID"
          className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-[13px] outline-none focus:border-brand-500"
        />
        <button type="button" className="ui-btn-primary shrink-0" onClick={() => void analyze()} disabled={busy}>
          {busy ? 'Analyzing…' : 'Analyze'}
        </button>
      </div>
      {error ? <p className="mt-2 text-[12px] text-red-700">{error}</p> : null}
      {reply ? <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700">{reply}</pre> : null}
    </div>
  )
}
