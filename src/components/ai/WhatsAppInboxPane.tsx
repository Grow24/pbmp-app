import { useEffect, useState } from 'react'

type Thread = {
  sender: string
  preview: string
  direction: string
  lastAt: string
  messageCount: number
}

type Message = {
  id: string
  sender: string
  direction: string
  text: string
  sent: boolean | null
  createdAt: string
}

const storageKey = 'pbmp-whatsapp-inbox-key'

function formatPhone(sender: string) {
  const digits = sender.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  }
  return sender
}

function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString()
}

export function WhatsAppInboxPane() {
  const [key, setKey] = useState(() => sessionStorage.getItem(storageKey) || '')
  const [draft, setDraft] = useState('')
  const [threads, setThreads] = useState<Thread[]>([])
  const [selected, setSelected] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [opened, setOpened] = useState(false)

  const loadThreads = async (accessKey: string) => {
    const response = await fetch('/api/channels/whatsapp/inbox', {
      headers: { 'X-WhatsApp-Inbox-Key': accessKey },
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'Inbox could not be opened')
    setThreads(Array.isArray(body.threads) ? body.threads : [])
  }

  const loadThread = async (accessKey: string, sender: string) => {
    if (!sender) {
      setMessages([])
      return
    }
    const response = await fetch(`/api/channels/whatsapp/inbox/${encodeURIComponent(sender)}`, {
      headers: { 'X-WhatsApp-Inbox-Key': accessKey },
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'Thread could not be opened')
    setMessages(Array.isArray(body.messages) ? body.messages : [])
  }

  useEffect(() => {
    if (!key) return
    let stopped = false
    const refresh = async () => {
      setLoading(true)
      try {
        await loadThreads(key)
        if (selected) await loadThread(key, selected)
        if (!stopped) {
          setOpened(true)
          setError('')
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Inbox could not be opened'
        if (!stopped) {
          setError(message)
          if (message.toLowerCase().includes('did not match') || message.toLowerCase().includes('not set')) {
            sessionStorage.removeItem(storageKey)
            setOpened(false)
            setKey('')
            setThreads([])
            setMessages([])
            setSelected('')
          }
        }
      } finally {
        if (!stopped) setLoading(false)
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 8000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [key, selected])

  if (!key || !opened) {
    return (
      <form
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
        onSubmit={(event) => {
          event.preventDefault()
          const next = draft.trim()
          if (!next) return
          sessionStorage.setItem(storageKey, next)
          setKey(next)
          setDraft('')
        }}
      >
        <p className="text-[13px] font-medium text-slate-800">WhatsApp inbox</p>
        <p className="text-[12px] leading-relaxed text-slate-600">
          Enter the inbox key to see messages sent to the business number. The key stays in this browser tab only.
        </p>
        <input
          type="password"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Inbox key"
          className="h-9 rounded border border-slate-200 px-2 text-[13px] outline-none focus:border-brand-500"
        />
        {error && <p className="text-[12px] text-red-700">{error}</p>}
        <button type="submit" className="h-9 rounded bg-brand-600 px-3 text-[13px] font-medium text-white">
          Open inbox
        </button>
      </form>
    )
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-48 shrink-0 flex-col border-r border-slate-200 bg-[#f7f7f8]">
        <div className="flex items-center justify-between px-2 py-2">
          <span className="text-[11px] font-medium text-slate-500">{loading ? 'Updating…' : 'Chats'}</span>
          <button
            type="button"
            className="text-[11px] text-slate-500 hover:text-slate-800"
            onClick={() => {
              sessionStorage.removeItem(storageKey)
              setKey('')
              setOpened(false)
              setThreads([])
              setMessages([])
              setSelected('')
            }}
          >
            Lock
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {threads.length === 0 && (
            <p className="px-2 py-3 text-[12px] leading-relaxed text-slate-500">
              No stored WhatsApp messages yet. New messages appear here after they arrive.
            </p>
          )}
          {threads.map((thread) => (
            <button
              key={thread.sender}
              type="button"
              onClick={() => setSelected(thread.sender)}
              className={`block w-full border-b border-slate-200 px-2 py-2 text-left ${
                selected === thread.sender ? 'bg-white' : 'hover:bg-white/70'
              }`}
            >
              <span className="block truncate text-[12px] font-medium text-slate-800">{formatPhone(thread.sender)}</span>
              <span className="mt-0.5 block truncate text-[11px] text-slate-500">{thread.preview}</span>
              <span className="mt-0.5 block text-[10px] text-slate-400">
                {thread.messageCount} · {formatTime(thread.lastAt)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {error && <p className="border-b border-red-100 bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p>}
        {!selected && !error && (
          <p className="p-3 text-[12px] text-slate-500">Select a number to read the stored messages.</p>
        )}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`max-w-[92%] rounded-lg px-2.5 py-2 text-[12px] leading-relaxed ${
                message.direction === 'out' ? 'ml-auto bg-emerald-50 text-slate-800' : 'bg-slate-100 text-slate-800'
              }`}
            >
              <p className="whitespace-pre-wrap">{message.text}</p>
              <p className="mt-1 text-[10px] text-slate-400">
                {message.direction === 'out' ? 'Reply' : 'Received'}
                {message.direction === 'out' && message.sent === false ? ' · not delivered' : ''}
                {' · '}
                {formatTime(message.createdAt)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
