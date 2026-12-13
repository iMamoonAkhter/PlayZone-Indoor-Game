import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errMsg } from '../../lib/api'
import { Alert, Spinner } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { notify } from '../../lib/toast'

export default function ChatLogs() {
  const [params, setParams] = useSearchParams()
  const unanswered = params.get('unanswered') === '1'
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [answering, setAnswering] = useState(null)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api.get('/admin/chat/logs', { params: { unanswered } }).then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e)))
  useEffect(() => { setRows(null); load() }, [unanswered]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveFaq = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/admin/kb/faqs', { question: answering.question, answer, category: 'general', resolve_log_id: answering.id }); setAnswering(null); setAnswer(''); notify.success('Answer saved as a new FAQ. The chatbot will use it shortly.'); load() } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }
  const dismiss = async (r) => { try { await api.patch(`/admin/chat/logs/${r.id}/resolve`); notify.info('Question dismissed.'); load() } catch (e) { notify.error(e) } }

  return (
    <>
      <AdminTitle title="Chat conversations" sub="Recent questions to PlayZone AI. Turn unanswered questions into FAQ answers in one click." >
        <button onClick={() => setParams({})} className={`btn-sm rounded-full px-4 ${!unanswered ? 'bg-pitch text-coal font-semibold' : 'bg-white/5'}`}>All recent</button>
        <button onClick={() => setParams({ unanswered: '1' })} className={`btn-sm rounded-full px-4 ${unanswered ? 'bg-pitch text-coal font-semibold' : 'bg-white/5'}`}>Could not answer</button>
      </AdminTitle>
      <Alert>{err}</Alert>
      {!rows ? <div className="flex items-center gap-2 text-white/60"><Spinner /> Loading…</div> : rows.length === 0 ? <p className="card text-white/55">{unanswered ? 'Nothing to review - the bot answered everything. 🎉' : 'No conversations yet.'}</p> : (
        <div className="grid gap-3">
          {rows.map((r) => (
            <div key={r.id} className={`card p-4 ${!r.answered && !r.resolved ? 'border-amber-400/40' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
                <span>{new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })} · intent <b className="text-white/70">{r.intent}</b> · source {r.source}</span>
                {!r.answered && !r.resolved && <span className="sample">Not answered</span>}
              </div>
              <p className="mt-2 font-semibold">“{r.question}”</p>
              <p className="mt-1 whitespace-pre-line text-sm text-white/65">{r.answer}</p>
              {!r.answered && !r.resolved && (
                <div className="mt-3 flex gap-2">
                  <button className="btn-primary btn-sm" onClick={() => { setAnswering(r); setAnswer('') }}>Add answer as FAQ</button>
                  <button className="btn-ghost btn-sm" onClick={() => dismiss(r)}>Dismiss</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {answering && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setAnswering(null)}>
          <form onSubmit={saveFaq} onClick={(e) => e.stopPropagation()} className="card grid w-full max-w-lg gap-4">
            <h3 className="text-2xl font-bold">Teach the bot</h3>
            <p className="text-sm text-white/60">Question: <b className="text-white">{answering.question}</b></p>
            <div><label className="label" htmlFor="ans">Answer</label><textarea id="ans" rows={5} className="input" required value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write the correct answer. The knowledge index rebuilds automatically." /></div>
            <div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save FAQ'}</button><button type="button" className="btn-ghost" onClick={() => setAnswering(null)}>Cancel</button></div>
          </form>
        </div>
      )}
    </>
  )
}
