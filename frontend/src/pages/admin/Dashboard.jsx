import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, errMsg, fmtTime, pkr } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { Alert, Icon, Spinner, StatusBadge } from '../../components/ui'
import { AdminTitle } from './AdminLayout'

function Stat({ label, value, sub, accent }) {
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-widest text-white/50">{label}</p>
      <p className={`mt-2 font-display text-4xl font-extrabold ${accent ? 'text-pitch' : ''}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-white/45">{sub}</p>}
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const load = () => api.get('/admin/dashboard').then((r) => { setD(r.data); setErr('') }).catch((e) => setErr(errMsg(e)))
  useEffect(() => { load(); const id = setInterval(load, 30000); return () => clearInterval(id) }, [])

  if (err) return <Alert>{err}</Alert>
  if (!d) return <div className="flex items-center gap-2 text-white/60"><Spinner /> Loading dashboard…</div>
  const maxHour = Math.max(1, ...d.busiest_hours.map((h) => h.count))
  return (
    <>
      <AdminTitle title="Dashboard" sub={`Signed in as ${user?.name || user?.email} · auto-refreshes every 30 seconds`}>
        <Link to="/admin/bookings?new=1" className="btn-primary btn-sm"><Icon name="plus" className="h-4 w-4" /> Manual booking</Link>
      </AdminTitle>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Today's bookings" value={d.counts.today} />
        <Stat label="Pending" value={d.counts.pending} sub="Need confirmation" accent={d.counts.pending > 0} />
        {d.revenue ? <Stat label="Revenue this week" value={pkr(d.revenue.week)} sub={d.revenue.note} /> : <Stat label="New bookings" value={d.counts.new} />}
        {d.revenue ? <Stat label="Revenue this month" value={pkr(d.revenue.month)} sub={d.revenue.note} /> : <Stat label="Open enquiries" value={d.counts.open_enquiries} />}
      </div>
      {(d.counts.unanswered_chats > 0 && user?.role === 'owner') && (
        <div className="mt-4"><Alert kind="warn">The chatbot couldn't answer {d.counts.unanswered_chats} question{d.counts.unanswered_chats > 1 ? 's' : ''}. <Link to="/admin/chat-logs?unanswered=1" className="underline">Review and add answers →</Link></Alert></div>
      )}
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 text-2xl font-bold">Today</h2>
          {d.todays_bookings.length === 0 ? <p className="text-white/50">No bookings today yet.</p> : (
            <ul className="divide-y divide-white/5">
              {d.todays_bookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div><p className="font-semibold">{b.time_label}</p><p className="text-white/55">{b.customer_name} · {b.team_name || b.sport}</p></div>
                  <div className="flex items-center gap-2"><StatusBadge status={b.status} /><Link to={`/admin/bookings?id=${b.id}`} className="text-pitch">Open</Link></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="mb-3 text-2xl font-bold">Upcoming (7 days)</h2>
          {d.upcoming.length === 0 ? <p className="text-white/50">Nothing upcoming.</p> : (
            <ul className="divide-y divide-white/5">
              {d.upcoming.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div><p className="font-semibold">{b.date_label} · {fmtTime(b.start_min)}</p><p className="text-white/55">{b.customer_name} · {pkr(b.amount)}</p></div>
                  <StatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="mb-4 text-2xl font-bold">Occupancy - next 7 days</h2>
          <div className="grid gap-2.5">
            {d.occupancy.map((o) => (
              <div key={o.date} className="grid grid-cols-[60px_1fr_70px] items-center gap-3 text-sm">
                <span className="text-white/60">{o.label}</span>
                <div className="h-3 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-pitch" style={{ width: `${Math.min(100, o.percent)}%` }} /></div>
                <span className="text-right text-white/70">{o.booked}/{o.capacity}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2 className="mb-4 text-2xl font-bold">Busiest hours (last 30 days)</h2>
          {d.busiest_hours.length === 0 ? <p className="text-white/50">Not enough data yet.</p> : (
            <div className="flex h-44 items-end gap-1.5">
              {d.busiest_hours.map((h) => (
                <div key={h.hour} className="group flex flex-1 flex-col items-center gap-1" title={`${h.label}: ${h.count} slot(s)`}>
                  <span className="text-[10px] text-white/50 opacity-0 group-hover:opacity-100">{h.count}</span>
                  <div className="w-full rounded-t bg-pitch/80 transition group-hover:bg-pitch" style={{ height: `${(h.count / maxHour) * 130}px` }} />
                  <span className="text-[10px] text-white/50">{h.label.replace(' ', '')}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
