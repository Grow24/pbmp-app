import { useState } from 'react'

export function SalesforceCoachCard() {
  const [subject, setSubject] = useState('United Oil Office Portable Generators')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reply, setReply] = useState('')

  const analyze = async () => {
    const next = subject.trim()
    if (!next || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/salesforce/sales-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: next }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || body.response || 'Salesforce Opportunity Analyzer could not run')
      }
      setReply(String(body.response || ''))
    } catch (err) {
      setReply('')
      setError(err instanceof Error ? err.message : 'Salesforce Opportunity Analyzer could not run')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[12px] font-medium text-slate-800">Salesforce Opportunity Analyzer</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
        Type an opportunity name or Opportunity ID. The same Salesforce agent used on WhatsApp reads the CRM opportunity and returns stage, risk, and the next action.
      </p>
      <div className="mt-2 flex gap-2">
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="United Oil Office Portable Generators or Opportunity ID"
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
