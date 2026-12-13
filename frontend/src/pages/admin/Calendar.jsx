import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, api, errMsg, fmtTime, todayKarachi } from '../../lib/api'
import { Alert, Icon, Spinner } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { notify } from '../../lib/toast'

const CLS = {
  available: 'border-pitch/30 bg-pitch/5',
  booked: 'border-sky-400/30 bg-sky-400/10',
  blocked: 'border-amber-400/40 bg-amber-400/10',
  past: 'border-white/5 bg-white/[.02] opacity-60',
}

export default function Calendar() {
  const [sports, setSports] = useState([])
  const [sportId, setSportId] = useState('')
  const [date, setDate] = useState(todayKarachi())
  const [day, setDay] = useState(null)
  const [sel, setSel] = useState([])
  const [reason, setReason] = useState('Maintenance')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.get('/admin/sports').then((r) => { setSports(r.data); const a = r.data.find((s) => s.is_active) || r.data[0]; if (a) setSportId(a.id) }) }, [])
  const load = () => sportId && api.get('/admin/calendar', { params: { sport_id: sportId, date } }).then((r) => { setDay(r.data); setErr('') }).catch((e) => setErr(errMsg(e)))
  useEffect(() => { setSel([]); load() }, [sportId, date]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (s) => { if (s.status !== 'available') return; setSel(sel.includes(s.start_min) ? sel.filter((x) => x !== s.start_min) : [...sel, s.start_min]) }
  const block = async () => {
    setBusy(true); setMsg(''); setErr('')
    try {
      const r = await api.post('/admin/blocks', { sport_id: Number(sportId), date, slot_mins: sel, reason })
      setMsg(`Blocked ${r.data.added} slot(s).${r.data.skipped_booked.length ? ` Skipped booked: ${r.data.skipped_booked.join(', ')}` : ''}`)
      notify.success(`Blocked ${r.data.added} slot(s).`)
      setSel([]); load()
    } catch (e) { setErr(errMsg(e)); notify.error(e) } finally { setBusy(false) }
  }
  const unblock = async (id) => { try { await api.delete(`/admin/blocks/${id}`); notify.success('Slot unblocked.'); load() } catch (e) { notify.error(e) } }

  return (
    <>
      <AdminTitle title="Slot calendar" sub="Tap free slots to select them, then block them for maintenance or a private event." />
      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Sport</label><select className="input" value={sportId} onChange={(e) => setSportId(e.target.value)}>{sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="label">Date</label>
          <div className="flex gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">‹</button>
            <input type="date" className="input py-2" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">›</button>
          </div></div>
        <div className="flex-1" />
        <div className="flex flex-wrap items-end gap-2">
          <div><label className="label">Reason</label><input className="input py-2" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <button className="btn-primary btn-sm" disabled={!sel.length || busy} onClick={block}>{busy ? <Spinner className="h-4 w-4" /> : <Icon name="lock" className="h-4 w-4" />} Block {sel.length || ''} slot(s)</button>
        </div>
      </div>
      {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}
      <Alert>{err}</Alert>
      <p className="mb-3 text-lg font-semibold">{day?.date_label}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {(day?.slots || []).map((s) => (
          <div key={s.start_min} onClick={() => toggle(s)} className={`rounded-xl border p-3 text-sm transition ${sel.includes(s.start_min) ? 'border-pitch bg-pitch text-coal' : CLS[s.status]} ${s.status === 'available' ? 'cursor-pointer hover:border-pitch' : ''}`}>
            <p className="font-semibold">{fmtTime(s.start_min)}</p>
            {s.booking ? (
              <Link to={`/admin/bookings?id=${s.booking.id}`} className="block truncate text-xs text-sky-300 underline" onClick={(e) => e.stopPropagation()}>{s.booking.reference} · {s.booking.customer_name}</Link>
            ) : s.status === 'blocked' ? (
              <div className="flex items-center justify-between gap-1 text-xs text-amber-200"><span className="truncate">{s.reason}</span><button onClick={(e) => { e.stopPropagation(); unblock(s.block_id) }} className="underline">Unblock</button></div>
            ) : <p className="text-xs opacity-60 capitalize">{s.status}</p>}
          </div>
        ))}
      </div>
    </>
  )
}
