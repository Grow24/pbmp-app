import { useState } from 'react'

export function AgentHarnessCard() {
  const [message, setMessage] = useState('Plan a five-day Goa holiday under ₹1 lakh, and book only after I approve.')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reply, setReply] = useState('')
  const [needsApproval, setNeedsApproval] = useState(false)

  const ask = async (text: string) => {
    const next = text.trim()
    if (!next || busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/agent/harness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: next }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.ok === false) {
        throw new Error(body.error || body.response || 'The main agent could not run')
      }
      setReply(String(body.response || ''))
      setNeedsApproval(Boolean(body.needs_approval))
    } catch (err) {
      setReply('')
      setNeedsApproval(false)
      setError(err instanceof Error ? err.message : 'The main agent could not run')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[12px] font-medium text-slate-800">PBMP Main Agent</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
        This is the general-purpose agent. It keeps the conversation, remembers preferences, and can ask the travel, booking, accounting, or support specialist.
        Travel and booking results are demonstration data. A booking or invoice waits for your approval.
      </p>
      <textarea
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        rows={3}
        className="mt-2 w-full rounded border border-slate-200 px-2 py-1.5 text-[13px] outline-none focus:border-brand-500"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="ui-btn-primary" onClick={() => void ask(message)} disabled={busy}>
          {busy ? 'Working…' : 'Ask main agent'}
        </button>
        {needsApproval ? (
          <>
            <button type="button" className="ui-btn" onClick={() => void ask('Approve booking')} disabled={busy}>
              Approve booking
            </button>
            <button type="button" className="ui-btn" onClick={() => void ask('Reject booking')} disabled={busy}>
              Reject booking
            </button>
          </>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-[12px] text-red-700">{error}</p> : null}
      {reply ? <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700">{reply}</pre> : null}
    </div>
  )
}
