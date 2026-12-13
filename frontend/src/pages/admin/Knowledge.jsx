import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, errMsg } from '../../lib/api'
import { Alert, Icon, Spinner } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { CrudTable } from './forms'
import { notify } from '../../lib/toast'

export default function Knowledge() {
  const [status, setStatus] = useState(null)
  const [docs, setDocs] = useState([])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const loadStatus = () => api.get('/admin/kb/status').then((r) => setStatus(r.data)).catch((e) => setErr(errMsg(e)))
  const loadDocs = () => api.get('/admin/kb/docs').then((r) => setDocs(r.data))
  useEffect(() => { loadStatus(); loadDocs() }, [])

  const rebuild = async () => {
    setBusy('rebuild'); setMsg(''); setErr('')
    try { const r = await api.post('/admin/kb/rebuild'); setMsg(`Index rebuilt: ${r.data.chunks} chunks (${r.data.backend} embeddings, ${r.data.engine}).`); notify.success('Chatbot index rebuilt.'); loadStatus() } catch (e) { setErr(errMsg(e)); notify.error(e) } finally { setBusy('') }
  }
  const upload = async (file) => {
    if (!file) return
    const fd = new FormData(); fd.append('file', file); setBusy('upload'); setMsg(''); setErr('')
    try { const r = await api.post('/admin/kb/docs', fd); setMsg(`Uploaded ${r.data.name} (${r.data.chars.toLocaleString()} characters). The index is rebuilding in the background.`); notify.success(`Uploaded ${r.data.name}.`); loadDocs(); setTimeout(loadStatus, 2500) } catch (e) { setErr(errMsg(e)); notify.error(e) } finally { setBusy('') }
  }
  const delDoc = async (d) => { if (!window.confirm(`Delete ${d.name}?`)) return; try { await api.delete(`/admin/kb/docs/${d.id}`); notify.success('Document deleted.'); loadDocs(); setTimeout(loadStatus, 2000) } catch (e) { notify.error(e) } }

  const idx = status?.index, llm = status?.llm
  return (
    <>
      <AdminTitle title="Chatbot knowledge" sub="Prices, hours and free slots are read live from the database - this page is for everything else.">
        <Link to="/admin/chat-logs?unanswered=1" className="btn-ghost btn-sm">Unanswered questions</Link>
        <button className="btn-primary btn-sm" onClick={rebuild} disabled={!!busy}>{busy === 'rebuild' ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} Rebuild knowledge index</button>
      </AdminTitle>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="card"><p className="text-xs uppercase tracking-widest text-white/50">Index</p><p className="mt-1 font-display text-3xl font-bold">{idx ? `${idx.chunks} chunks` : '…'}</p><p className="text-xs text-white/50">{idx && `${idx.engine} · ${idx.backend} embeddings${idx.dirty ? ' · rebuilding…' : ''}`}</p></div>
        <div className="card"><p className="text-xs uppercase tracking-widest text-white/50">AI model</p><p className="mt-1 break-all text-sm font-semibold">{llm?.working_model || llm?.configured_model || '…'}</p>
          <p className="text-xs text-white/50">{!llm ? '' : !llm.has_token ? 'No HF token - using FAQ/template answers' : !llm.enabled ? 'LLM disabled (CHAT_USE_LLM=0)' : llm.working_model ? 'Connected' : llm.last_error ? 'Not reachable - using fallback answers' : 'Not used yet'}</p></div>
        <div className="card"><p className="text-xs uppercase tracking-widest text-white/50">Embeddings</p><p className="mt-1 break-all text-sm font-semibold">{status?.embed_model}</p><p className="text-xs text-white/50">hf = HF API · local = on this PC · hash = offline fallback</p></div>
      </div>
      {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}
      <Alert>{err}</Alert>
      <div className="grid gap-6">
        <CrudTable title="FAQ entries" endpoint="/admin/kb/faqs" onChange={() => setTimeout(loadStatus, 2000)}
          help="Write answers in plain words. Don't put prices or free slots here - the bot reads those live. Entries marked sample were written from the sample settings and should be checked with Play Zone."
          blank={{ question: '', answer: '', category: 'general', is_active: true }}
          columns={[
            { label: 'Question', render: (r) => <span className="font-medium">{r.question} </span> },
            { label: 'Answer', render: (r) => <span className="line-clamp-2 text-white/70">{r.answer}</span> },
            { label: 'Category', key: 'category' },
            { label: 'Active', render: (r) => (r.is_active ? 'Yes' : 'No') },
          ]}
          fields={[
            { key: 'question', label: 'Question', required: true },
            { key: 'answer', label: 'Answer', type: 'textarea', required: true },
            { key: 'category', label: 'Category', type: 'select', options: ['general', 'booking', 'payment', 'policy', 'facilities', 'location', 'hours', 'contact', 'corporate', 'sports'].map((c) => [c, c]) },
            { key: 'is_active', label: 'Active', type: 'checkbox' },
          ]} />
        <section className="card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-2xl font-bold">Documents</h2>
            <label className="btn-primary btn-sm cursor-pointer">{busy === 'upload' ? <Spinner className="h-4 w-4" /> : <Icon name="upload" className="h-4 w-4" />} Upload PDF / TXT / MD
              <input type="file" accept=".pdf,.txt,.md" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} /></label>
          </div>
          <p className="mb-3 text-sm text-white/55">Rules sheets, tournament formats, menus… The text is split into chunks and added to the index.</p>
          {docs.length === 0 ? <p className="text-white/45">No documents uploaded.</p> : (
            <ul className="divide-y divide-white/5">{docs.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2 text-sm"><span>{d.name} <span className="text-white/45">· {d.chars.toLocaleString()} chars</span></span><button onClick={() => delDoc(d)} className="text-white/50 hover:text-red-400" aria-label="Delete"><Icon name="trash" className="h-4 w-4" /></button></li>
            ))}</ul>
          )}
        </section>
      </div>
    </>
  )
}
