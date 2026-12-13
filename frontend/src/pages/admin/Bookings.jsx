import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errMsg, fmtTime, pkr, todayKarachi } from '../../lib/api'
import { Alert, Icon, Spinner, StatusBadge } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { notify } from '../../lib/toast'

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show']
const NEXT = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'no_show', 'cancelled'], completed: [], cancelled: ['pending'], no_show: ['completed'] }

function Drawer({ id, onClose, onChanged }) {
  const [b, setB] = useState(null)
  const [shot, setShot] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState('')
  useEffect(() => {
    let url
    api.get(`/admin/bookings/${id}`).then((r) => {
      setB(r.data); setNotes(r.data.notes || '')
      window.dispatchEvent(new Event('pz-refresh-counts'))
      if (r.data.has_screenshot) {
        api.get(`/admin/bookings/${id}/screenshot`, { responseType: 'blob' }).then((s) => { url = URL.createObjectURL(s.data); setShot(url) }).catch(() => {})
      }
    }).catch((e) => setErr(errMsg(e)))
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [id])
  const setStatus = async (status) => {
    setBusy(status); setErr('')
    try { const r = await api.patch(`/admin/bookings/${id}`, { status, notes }); setB(r.data); onChanged(); notify.success(`Booking ${r.data.reference} marked ${status.replace('_', '-')}.`) } catch (e) { setErr(errMsg(e)); notify.error(e) } finally { setBusy('') }
  }
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-white/10 bg-coal-800 p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Booking details">
        <div className="flex items-center justify-between"><h2 className="text-3xl font-extrabold">Booking</h2><button onClick={onClose} className="rounded-lg p-2 hover:bg-white/10" aria-label="Close"><Icon name="x" /></button></div>
        {!b ? <div className="mt-6 flex items-center gap-2 text-white/60"><Spinner /> Loading…</div> : (
          <div className="mt-4 grid gap-5">
            <div className="flex items-center justify-between"><span className="font-display text-3xl font-bold tracking-widest text-pitch">{b.reference}</span><StatusBadge status={b.status} /></div>
            <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
              <dt className="text-white/50">Customer</dt><dd className="font-semibold">{b.customer_name}</dd>
              <dt className="text-white/50">Phone</dt><dd><a href={`tel:${b.phone}`} className="inline-flex items-center gap-1 text-pitch underline"><Icon name="phone" className="h-4 w-4" />{b.phone}</a></dd>
              <dt className="text-white/50">Team</dt><dd>{b.team_name || '-'}{b.players ? ` · ${b.players} players` : ''}</dd>
              <dt className="text-white/50">Sport</dt><dd>{b.sport}</dd>
              <dt className="text-white/50">Date</dt><dd>{b.date_label}</dd>
              <dt className="text-white/50">Time</dt><dd>{b.time_label}</dd>
              <dt className="text-white/50">Amount</dt><dd className="font-semibold">{pkr(b.amount)}</dd>
              <dt className="text-white/50">Payment</dt><dd>{b.payment_method === 'advance' ? 'Advance (screenshot)' : 'Pay at venue'}</dd>
              <dt className="text-white/50">Source</dt><dd className="capitalize">{b.source}</dd>
              <dt className="text-white/50">Created</dt><dd>{new Date(b.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}</dd>
            </dl>
            {b.has_screenshot && (
              <div><p className="label">Payment screenshot</p>{shot ? <a href={shot} target="_blank" rel="noreferrer"><img src={shot} alt="Payment screenshot" className="max-h-80 rounded-xl border border-white/10" /></a> : <Spinner />}</div>
            )}
            <div><label className="label" htmlFor="notes">Notes</label><textarea id="notes" rows={3} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <Alert>{err}</Alert>
            <div className="flex flex-wrap gap-2">
              {NEXT[b.status].map((s) => (
                <button key={s} disabled={!!busy} onClick={() => setStatus(s)} className={s === 'cancelled' ? 'btn-ghost btn-sm border-red-500/40 text-red-300 hover:border-red-400 hover:text-red-200' : 'btn-primary btn-sm'}>
                  {busy === s ? <Spinner className="h-4 w-4" /> : null} Mark {s.replace('_', '-')}
                </button>
              ))}
              <button disabled={!!busy} onClick={() => setStatus(b.status)} className="btn-ghost btn-sm">Save notes</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ManualBooking({ onClose, onDone }) {
  const [sports, setSports] = useState([])
  const [f, setF] = useState({ sport_id: '', date: todayKarachi(), start_min: '', count: 1, customer_name: '', phone: '', team_name: '', players: '', source: 'phone', status: 'confirmed', notes: '' })
  const [slots, setSlots] = useState([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get('/admin/sports').then((r) => { setSports(r.data); const a = r.data.find((s) => s.is_active) || r.data[0]; if (a) setF((x) => ({ ...x, sport_id: a.id })) }) }, [])
  useEffect(() => {
    if (!f.sport_id || !f.date) return
    api.get('/admin/calendar', { params: { sport_id: f.sport_id, date: f.date } }).then((r) => setSlots(r.data.slots)).catch(() => setSlots([]))
  }, [f.sport_id, f.date])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api.post('/admin/bookings', { ...f, sport_id: Number(f.sport_id), start_min: Number(f.start_min), count: Number(f.count), players: Number(f.players || 0) })
      notify.success('Manual booking added.')
      onDone()
    } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }
  const free = slots.filter((s) => s.status === 'available' || s.status === 'past')
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="card grid max-h-[90vh] w-full max-w-xl gap-4 overflow-y-auto sm:grid-cols-2" role="dialog" aria-label="Manual booking">
        <div className="flex items-center justify-between sm:col-span-2"><h2 className="text-3xl font-extrabold">Manual booking</h2><button type="button" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div>
        <div><label className="label">Sport</label><select className="input" value={f.sport_id} onChange={set('sport_id')}>{sports.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_active ? '' : ' (inactive)'}</option>)}</select></div>
        <div><label className="label">Date</label><input type="date" className="input" value={f.date} onChange={set('date')} required /></div>
        <div><label className="label">Start time</label><select className="input" required value={f.start_min} onChange={set('start_min')}><option value="">Choose…</option>{free.map((s) => <option key={s.start_min} value={s.start_min}>{fmtTime(s.start_min)} · {pkr(s.price)}{s.status === 'past' ? ' (past)' : ''}</option>)}</select></div>
        <div><label className="label">Hours / slots</label><select className="input" value={f.count} onChange={set('count')}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></div>
        <div><label className="label">Customer name</label><input className="input" required value={f.customer_name} onChange={set('customer_name')} /></div>
        <div><label className="label">Phone</label><input className="input" required minLength={10} value={f.phone} onChange={set('phone')} /></div>
        <div><label className="label">Team name</label><input className="input" value={f.team_name} onChange={set('team_name')} /></div>
        <div><label className="label">Players</label><input type="number" min={0} className="input" value={f.players} onChange={set('players')} /></div>
        <div><label className="label">Source</label><select className="input" value={f.source} onChange={set('source')}><option value="phone">Phone call</option><option value="walkin">Walk-in</option></select></div>
        <div><label className="label">Status</label><select className="input" value={f.status} onChange={set('status')}><option value="confirmed">Confirmed</option><option value="pending">Pending</option></select></div>
        <div className="sm:col-span-2"><label className="label">Notes</label><input className="input" value={f.notes} onChange={set('notes')} /></div>
        <div className="grid gap-3 sm:col-span-2"><Alert>{err}</Alert><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save booking'}</button></div>
      </form>
    </div>
  )
}

export default function Bookings() {
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState({ status: '', date_from: '', date_to: '', q: '', source: '' })
  const [data, setData] = useState({ items: [], total: 0 })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [manual, setManual] = useState(params.get('new') === '1')
  const openId = params.get('id')

  const load = () => {
    setLoading(true)
    const p = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
    api.get('/admin/bookings', { params: { ...p, page } }).then((r) => { setData(r.data); setErr('') }).catch((e) => setErr(errMsg(e))).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [filters, page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const id = setInterval(load, 30000); return () => clearInterval(id) }) // auto-refresh
  const set = (k) => (e) => { setPage(1); setFilters({ ...filters, [k]: e.target.value }) }
  const today = todayKarachi()
  const pages = Math.max(1, Math.ceil(data.total / 25))

  return (
    <>
      <AdminTitle title="Bookings" sub={`${data.total} booking(s) · refreshes every 30s`}>
        <button className="btn-ghost btn-sm" onClick={() => api.post('/admin/bookings/mark-seen').then(() => { notify.success('All bookings marked as seen.'); load(); window.dispatchEvent(new Event('pz-refresh-counts')) })}>Mark all seen</button>
        <button className="btn-primary btn-sm" onClick={() => setManual(true)}><Icon name="plus" className="h-4 w-4" /> Manual booking</button>
      </AdminTitle>
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input className="input lg:col-span-2" placeholder="Search ref, name, phone, team…" value={filters.q} onChange={set('q')} aria-label="Search" />
        <select className="input" value={filters.status} onChange={set('status')} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', '-')}</option>)}</select>
        <select className="input" value={filters.source} onChange={set('source')} aria-label="Source"><option value="">All sources</option><option value="online">Online</option><option value="phone">Phone</option><option value="walkin">Walk-in</option></select>
        <input type="date" className="input" value={filters.date_from} onChange={set('date_from')} aria-label="From date" />
        <input type="date" className="input" value={filters.date_to} onChange={set('date_to')} aria-label="To date" />
        <div className="flex flex-wrap gap-2 lg:col-span-6">
          <button className="btn-ghost btn-sm" onClick={() => setFilters({ ...filters, date_from: today, date_to: today })}>Today</button>
          <button className="btn-ghost btn-sm" onClick={() => setFilters({ ...filters, date_from: today, date_to: '' })}>Upcoming</button>
          <button className="btn-ghost btn-sm" onClick={() => setFilters({ ...filters, status: 'pending' })}>Pending only</button>
          <button className="btn-ghost btn-sm" onClick={() => setFilters({ status: '', date_from: '', date_to: '', q: '', source: '' })}>Clear</button>
        </div>
      </div>
      <Alert>{err}</Alert>
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-coal-800">
        <table className="table-pz min-w-[760px]">
          <thead><tr><th>Ref</th><th>Date & time</th><th>Customer</th><th>Amount</th><th>Payment</th><th>Source</th><th>Status</th></tr></thead>
          <tbody>
            {data.items.map((b) => (
              <tr key={b.id} onClick={() => setParams({ id: b.id })} className={`cursor-pointer hover:bg-white/5 ${!b.seen_by_admin ? 'bg-pitch/5' : ''}`}>
                <td className="font-mono font-semibold text-pitch">{b.reference}{!b.seen_by_admin && <span className="ml-2 rounded bg-red-500 px-1.5 text-[10px] font-bold text-white">NEW</span>}</td>
                <td>{b.date_label}<br /><span className="text-white/55">{b.time_label}</span></td>
                <td>{b.customer_name}<br /><a href={`tel:${b.phone}`} onClick={(e) => e.stopPropagation()} className="text-white/55 hover:text-pitch">{b.phone}</a></td>
                <td>{pkr(b.amount)}</td>
                <td>{b.payment_method === 'advance' ? <span className="text-amber-300">Advance{b.has_screenshot ? ' 📎' : ''}</span> : 'Venue'}</td>
                <td className="capitalize">{b.source}</td>
                <td><StatusBadge status={b.status} /></td>
              </tr>
            ))}
            {!loading && data.items.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-white/50">No bookings match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span>Page {page} of {pages}</span>
          <button className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      {openId && <Drawer id={openId} onClose={() => setParams({})} onChanged={load} />}
      {manual && <ManualBooking onClose={() => { setManual(false); setParams({}) }} onDone={() => { setManual(false); setParams({}); load() }} />}
    </>
  )
}
