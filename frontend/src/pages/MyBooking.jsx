import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, errMsg, pkr } from '../lib/api'
import { useSite } from '../lib/site'
import { Alert, Icon, PageHero, Spinner, StatusBadge } from '../components/ui'
import { notify } from '../lib/toast'

const EXPLAIN = {
  pending: 'Play Zone has received your booking and will confirm it shortly. If you paid an advance, they are checking the payment.',
  confirmed: 'Your slot is confirmed. Please arrive 10 minutes early.',
  completed: 'This booking has been played. Thanks for visiting!',
  cancelled: 'This booking was cancelled. Call us if you think this is a mistake.',
  no_show: 'This booking was marked as a no-show.',
}

export default function MyBooking() {
  const { site } = useSite()
  const [params] = useSearchParams()
  const [ref, setRef] = useState(params.get('ref') || '')
  const [phone, setPhone] = useState('')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setRes(null); setBusy(true)
    try { const r = await api.post('/bookings/lookup', { reference: ref, phone }); setRes(r.data); notify.success(`Booking ${r.data.reference} found - status: ${String(r.data.status).replace('_', '-')}.`) } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHero eyebrow="My booking" title="Check your booking" image="/images/gallery-4.jpg">Enter your booking reference and the phone number you booked with.</PageHero>
      <div className="container-pz grid max-w-3xl gap-6 py-10">
        <form onSubmit={submit} className="card grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div><label className="label" htmlFor="ref">Booking reference</label><input id="ref" className="input uppercase" placeholder="PZ-ABC123" required value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          <div><label className="label" htmlFor="ph">Phone</label><input id="ph" className="input" inputMode="tel" placeholder="03XX XXXXXXX" required value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Check'}</button>
        </form>
        <Alert>{err}</Alert>
        {res && (
          <div className="card reveal">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-display text-3xl font-extrabold tracking-widest text-pitch">{res.reference}</p>
              <StatusBadge status={res.status} />
            </div>
            <p className="mt-3 text-white/70">{EXPLAIN[res.status]}</p>
            <dl className="mt-5 grid grid-cols-2 gap-y-2 text-sm sm:grid-cols-4">
              <dt className="text-white/50">Sport</dt><dd>{res.sport}</dd>
              <dt className="text-white/50">Date</dt><dd>{res.date_label}</dd>
              <dt className="text-white/50">Time</dt><dd>{res.time_label}</dd>
              <dt className="text-white/50">Total</dt><dd>{pkr(res.amount)}</dd>
              <dt className="text-white/50">Name</dt><dd>{res.customer_name}</dd>
              <dt className="text-white/50">Team</dt><dd>{res.team_name || '-'}</dd>
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={`tel:${site?.business?.phone_tel}`} className="btn-ghost btn-sm"><Icon name="phone" className="h-4 w-4" /> Call to change or cancel</a>
              <Link to="/policy" className="btn-ghost btn-sm">Cancellation & refund policy</Link>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
