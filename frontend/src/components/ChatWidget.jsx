import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, errMsg, pkr } from '../lib/api'
import { Icon } from './ui'

const QUICK = ['Slots today', 'Price per hour', 'How to book', 'Location']
const STORE = 'pz_chat_v1'

function sessionId() {
  let id = sessionStorage.getItem('pz_chat_sid')
  if (!id) { id = (crypto.randomUUID?.() || String(Math.random()).slice(2)).replace(/-/g, '').slice(0, 24); sessionStorage.setItem('pz_chat_sid', id) }
  return id
}

const WELCOME = {
  role: 'bot',
  text: "Assalam-o-Alaikum! I'm PlayZone AI. Ask me about free slots, prices, timings or how to book - English or Roman Urdu both work.",
  quick: QUICK,
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(STORE)) || [WELCOME] } catch { return [WELCOME] }
  })
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const nav = useNavigate()

  useEffect(() => { sessionStorage.setItem(STORE, JSON.stringify(msgs.slice(-40))) }, [msgs])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }) }, [msgs, busy, open])
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 150) }, [open])

  const send = async (text) => {
    const q = (text ?? input).trim()
    if (!q || busy) return
    setInput('')
    setMsgs((m) => [...m, { role: 'user', text: q }])
    setBusy(true)
    try {
      const r = await api.post('/chat', { message: q, session_id: sessionId() })
      setMsgs((m) => [...m, { role: 'bot', text: r.data.answer, chips: r.data.chips, links: r.data.links, quick: r.data.quick_replies }])
    } catch (e) {
      const msg = e?.response?.status === 429 ? 'You are sending messages quickly - please wait a minute.' : errMsg(e)
      setMsgs((m) => [...m, { role: 'bot', text: `${msg} For help right away, call 0331 7776024.`, quick: QUICK }])
    } finally { setBusy(false) }
  }

  const last = msgs[msgs.length - 1]
  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-pitch px-5 py-3.5 font-semibold text-coal shadow-2xl animate-ring hover:bg-pitch-300" aria-label="Ask PlayZone AI">
          <Icon name="chat" className="h-5 w-5" /> <span className="hidden sm:inline">Ask PlayZone AI</span><span className="sm:hidden">Ask AI</span>
        </button>
      )}
      {open && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-coal-800 shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[600px] sm:w-[390px] sm:rounded-2xl" role="dialog" aria-label="PlayZone AI chat">
          <div className="flex items-center justify-between border-b border-white/10 bg-coal-700 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-pitch text-coal"><Icon name="chat" className="h-5 w-5" /></span>
              <div>
                <p className="font-semibold leading-tight">PlayZone AI</p>
                <p className="text-xs text-pitch">Live slots & prices · 24/7</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => { setMsgs([WELCOME]); sessionStorage.removeItem('pz_chat_sid') }} className="rounded-lg px-2 py-1 text-xs text-white/50 hover:text-white" title="New chat">Clear</button>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-white/70 hover:bg-white/10" aria-label="Close chat"><Icon name="x" /></button>
            </div>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'rounded-br-md bg-pitch text-coal' : 'rounded-bl-md bg-coal-600 text-white/90'}`}>
                  {m.text}
                  {m.chips?.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.chips.map((c) => (
                        <button key={c.url} onClick={() => { nav(c.url); setOpen(false) }} className="rounded-full border border-pitch/50 bg-pitch/10 px-3 py-1 text-xs font-semibold text-pitch hover:bg-pitch hover:text-coal">
                          {c.label}{c.price ? ` · ${pkr(c.price)}` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  {m.links?.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.links.map((l) => l.prompt ? (
                        <button key={l.label} onClick={() => send(l.prompt)} className="rounded-full border border-white/20 px-3 py-1 text-xs hover:border-pitch hover:text-pitch">{l.label}</button>
                      ) : l.external ? (
                        <a key={l.label} href={l.url} target={l.url.startsWith('tel:') ? undefined : '_blank'} rel="noreferrer" className="rounded-full border border-white/20 px-3 py-1 text-xs hover:border-pitch hover:text-pitch">{l.label}</a>
                      ) : (
                        <Link key={l.label} to={l.url} className="rounded-full border border-white/20 px-3 py-1 text-xs hover:border-pitch hover:text-pitch">{l.label}</Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start" aria-label="PlayZone AI is typing">
                <div className="flex gap-1 rounded-2xl rounded-bl-md bg-coal-600 px-4 py-3">
                  {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 rounded-full bg-pitch animate-blink" style={{ animationDelay: `${d * 0.2}s` }} />)}
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          {last?.role === 'bot' && !busy && (
            <div className="flex gap-1.5 overflow-x-auto border-t border-white/5 px-3 py-2">
              {(last.quick || QUICK).map((q) => (
                <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-pitch hover:text-pitch">{q}</button>
              ))}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send() }} className="flex gap-2 border-t border-white/10 p-3">
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} placeholder="e.g. kal raat 10 baje slot khali hai?" className="input py-2.5 text-sm" aria-label="Message" />
            <button disabled={busy || !input.trim()} className="btn-primary px-3.5 py-2.5" aria-label="Send"><Icon name="send" className="h-5 w-5" /></button>
          </form>
          <p className="pb-2 text-center text-[10px] text-white/35">AI assistant · it can't make bookings · call 0331 7776024 for help</p>
        </div>
      )}
    </>
  )
}
