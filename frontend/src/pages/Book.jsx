import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { addDays, api, errMsg, fmtTime, niceDate, pkr, todayKarachi } from '../lib/api'
import { useSite } from '../lib/site'
import { Alert, Icon, PageHero, Spinner, useCopy } from '../components/ui'
import { notify } from '../lib/toast'

const STATUS_CLS = {
  available: 'border-pitch/40 bg-pitch/5 hover:bg-pitch/15 text-white',
  booked: 'border-white/5 bg-white/5 text-white/30 line-through cursor-not-allowed',
  blocked: 'border-amber-500/20 bg-amber-500/5 text-amber-200/40 cursor-not-allowed',
  past: 'border-white/5 bg-transparent text-white/20 cursor-not-allowed',
}

function Step({ n, title, children, done }) {
  return (
    <section className="card">
      <h2 className="mb-4 flex items-center gap-3 text-2xl font-bold">
        <span className={`grid h-8 w-8 place-items-center rounded-full text-base ${done ? 'bg-pitch text-coal' : 'bg-white/10'}`}>{done ? <Icon name="check" className="h-4 w-4" /> : n}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

export default function Book() {
  const { site } = useSite()
  const [params, setParams] = useSearchParams()
  const today = site?.today || todayKarachi()
  const sports = site?.sports || []
  const cfg = site?.booking || {}
  const pay = site?.payment || {}
  const maxSlots = cfg.max_slots_per_booking || 4

  const [sportSlug, setSportSlug] = useState(params.get('sport') || '')
  const [date, setDate] = useState(params.get('date') || today)
  const [day, setDay] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [sel, setSel] = useState([]) // selected start minutes (consecutive)
  const [form, setForm] = useState({ customer_name: '', phone: '', team_name: '', players: '', payment_method: 'venue' })
  const [shot, setShot] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const [copied, setCopied] = useState(false)
  const copy = useCopy()

  const sport = sports.find((s) => s.slug === sportSlug) || null
  useEffect(() => { if (!sportSlug && sports.length) setSportSlug(sports[0].slug) }, [sports, sportSlug])
  useEffect(() => { if (cfg.allow_pay_at_venue === false && cfg.allow_advance) setForm((f) => ({ ...f, payment_method: 'advance' })) }, [cfg.allow_pay_at_venue, cfg.allow_advance])

  const load = async (keepSel = false) => {
    if (!sportSlug || !date) return
    setLoading(true); setLoadErr('')
    try {
      const r = await api.get('/availability', { params: { sport: sportSlug, date } })
      setDay(r.data)
      if (!keepSel) {
        const pre = Number(params.get('start'))
        const preDate = params.get('date')
        const ok = r.data.slots.find((s) => s.start_min === pre && s.status === 'available')
        setSel(ok && preDate === date ? [pre] : [])
      }
    } catch (e) { setLoadErr(errMsg(e)); setDay(null) } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [sportSlug, date]) // eslint-disable-line react-hooks/exhaustive-deps

  const slotMap = useMemo(() => Object.fromEntries((day?.slots || []).map((s) => [s.start_min, s])), [day])
  const step = day?.slot_minutes || cfg.slot_minutes || 60
  const chosen = sel.map((m) => slotMap[m]).filter(Boolean)
  const total = chosen.reduce((a, s) => a + s.price, 0)
  const advance = Math.round(total * (cfg.advance_percent || 0) / 100)

  const toggle = (s) => {
    if (s.status !== 'available') return
    setError('')
    if (sel.includes(s.start_min)) {
      // un-select from an end; clicking a middle slot resets to that slot
      if (s.start_min === sel[0]) setSel(sel.slice(1))
      else if (s.start_min === sel[sel.length - 1]) setSel(sel.slice(0, -1))
      else setSel([s.start_min])
      return
    }
    if (sel.length && sel.length < maxSlots) {
      if (s.start_min === sel[sel.length - 1] + step) return setSel([...sel, s.start_min])
      if (s.start_min === sel[0] - step) return setSel([s.start_min, ...sel])
    }
    if (sel.length >= maxSlots && (s.start_min === sel[sel.length - 1] + step || s.start_min === sel[0] - step)) {
      setError(`You can book up to ${maxSlots} consecutive slots online. Call us for longer bookings.`)
      notify.warn(`Up to ${maxSlots} slots can be booked online. Call us for longer bookings.`)
      return
    }
    setSel([s.start_min])
  }

  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i))
  const maxDate = addDays(today, (cfg.booking_window_days || 30))
  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!chosen.length) { notify.warn('Please pick at least one free slot.'); return setError('Please pick at least one free slot.') }
    if (form.payment_method === 'advance' && !shot) { notify.warn('Please upload your payment screenshot.'); return setError('Please upload your payment screenshot for advance payment.') }
    const fd = new FormData()
    fd.append('sport_id', sport.id); fd.append('date', date); fd.append('start_min', sel[0]); fd.append('count', sel.length)
    Object.entries(form).forEach(([k, v]) => fd.append(k, k === 'players' ? Number(v || 0) : v))
    if (form.payment_method === 'advance' && shot) fd.append('screenshot', shot)
    setSubmitting(true)
    try {
      const r = await api.post('/bookings', fd)
      setDone(r.data)
      notify.success(`Booking received! Your reference is ${r.data.reference}.`, { autoClose: 6000 })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(errMsg(err))
      notify.error(err?.response?.status === 409 ? 'Sorry, that slot was just booked by someone else. Please pick another time.' : err)
      if (err?.response?.status === 409) load(true)
    } finally { setSubmitting(false) }
  }

  if (done) {
    return (
      <div className="container-pz max-w-2xl py-16">
        <div className="card text-center reveal">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-pitch text-coal"><Icon name="check" className="h-8 w-8" /></span>
          <h1 className="mt-5 text-4xl font-extrabold">Booking received!</h1>
          <p className="mt-2 text-white/70">Your booking is <b className="text-amber-300">pending</b> until Play Zone confirms it. Save your reference:</p>
          <div className="mx-auto mt-6 flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-pitch/40 bg-pitch/10 px-5 py-4">
            <span className="whitespace-nowrap font-display text-3xl font-extrabold tracking-wider text-pitch sm:text-4xl">{done.reference}</span>
            <button className="btn-primary btn-sm" onClick={async () => { if (await copy(done.reference)) { notify.info('Reference copied', { autoClose: 1500 }); setCopied(true); setTimeout(() => setCopied(false), 2000) } }}>
              <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" /> {copied ? 'Copied' : 'Copy reference'}
            </button>
          </div>
          <dl className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-y-2 text-left text-sm">
            <dt className="text-white/50">Sport</dt><dd>{done.sport}</dd>
            <dt className="text-white/50">Date</dt><dd>{done.date_label}</dd>
            <dt className="text-white/50">Time</dt><dd>{done.time_label}</dd>
            <dt className="text-white/50">Total</dt><dd>{pkr(done.amount)}</dd>
            <dt className="text-white/50">Payment</dt><dd>{done.payment_method === 'advance' ? 'Advance (screenshot sent)' : 'Pay at venue'}</dd>
          </dl>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to={`/my-booking?ref=${done.reference}`} className="btn-ghost">Check status</Link>
            <a href={`tel:${site?.business?.phone_tel}`} className="btn-ghost"><Icon name="phone" /> Call us</a>
            <button className="btn-primary" onClick={() => { setDone(null); setSel([]); setParams({}); load() }}>Book another</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHero eyebrow="Book a slot" title="Grab your hour" image="/images/gallery-1.jpg">
        Pick a date, tap the free hours and you're done. Peak and off-peak prices are applied automatically.
      </PageHero>
      <div className="container-pz grid grid-cols-1 gap-6 py-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          <Step n={1} title="Choose sport" done={!!sport}>
            <div className="flex flex-wrap gap-2">
              {sports.map((s) => (
                <button key={s.slug} onClick={() => setSportSlug(s.slug)} className={`rounded-xl border px-4 py-3 text-left transition ${s.slug === sportSlug ? 'border-pitch bg-pitch/10' : 'border-white/15 hover:border-white/40'}`}>
                  <p className="font-semibold">{s.name}</p><p className="text-xs text-white/50">Up to {s.max_players_per_side} per side</p>
                </button>
              ))}
              {!sports.length && <p className="text-white/60">Loading sports…</p>}
            </div>
          </Step>

          <Step n={2} title="Pick a date" done={!!date}>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
              {days.map((d) => (
                <button key={d} onClick={() => setDate(d)} className={`min-w-[68px] rounded-xl border px-3 py-2 text-center transition ${d === date ? 'border-pitch bg-pitch text-coal' : 'border-white/15 hover:border-white/40'}`}>
                  <p className="text-xs uppercase opacity-70">{d === today ? 'Today' : niceDate(d, { weekday: 'short' })}</p>
                  <p className="font-display text-2xl font-bold leading-tight">{niceDate(d, { day: '2-digit' })}</p>
                  <p className="text-[11px] opacity-70">{niceDate(d, { month: 'short' })}</p>
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center gap-3 text-sm text-white/60">Other date:
              <input type="date" className="input w-auto py-2" min={today} max={maxDate} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </label>
          </Step>

          <Step n={3} title="Select hours" done={sel.length > 0}>
            <div className="mb-4 flex flex-wrap gap-4 text-xs text-white/60">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-pitch/60 bg-pitch/10" /> Available</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-pitch" /> Selected</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-white/10" /> Booked</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-500/20" /> Blocked</span>
              <span className="flex items-center gap-1.5"><span className="rounded bg-pitch/20 px-1 text-[9px] font-bold text-pitch">PEAK</span> Peak rate</span>
            </div>
            {loadErr && <Alert>{loadErr}</Alert>}
            {loading && !day ? <div className="flex items-center gap-2 text-white/60"><Spinner /> Loading slots…</div> : (
              <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
                {(day?.slots || []).map((s) => {
                  const on = sel.includes(s.start_min)
                  return (
                    <button key={s.start_min} onClick={() => toggle(s)} disabled={s.status !== 'available'} title={s.status === 'blocked' ? s.reason : s.status}
                      className={`relative rounded-xl border px-3 py-2.5 text-left transition ${on ? 'border-pitch bg-pitch text-coal' : STATUS_CLS[s.status]}`}>
                      <p className="font-semibold">{fmtTime(s.start_min)}</p>
                      <p className={`text-xs ${on ? 'text-coal/70' : 'opacity-60'}`}>{s.status === 'available' ? pkr(s.price) : s.status === 'past' ? 'Passed' : s.status === 'blocked' ? 'Unavailable' : 'Booked'}</p>
                      {s.is_peak && s.status === 'available' && <span className={`absolute right-2 top-2 rounded px-1 text-[9px] font-bold ${on ? 'bg-coal/20' : 'bg-pitch/20 text-pitch'}`}>PEAK</span>}
                    </button>
                  )
                })}
              </div>
            )}
            <p className="mt-3 text-xs text-white/50">Tap the next or previous hour to extend (up to {maxSlots} consecutive slots of {step} minutes).</p>
          </Step>

          <Step n={4} title="Your details" done={false}>
            <form id="book-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="bn">Full name *</label><input id="bn" className="input" required minLength={2} maxLength={120} value={form.customer_name} onChange={setF('customer_name')} autoComplete="name" /></div>
              <div><label className="label" htmlFor="bp">Phone *</label><input id="bp" className="input" required inputMode="tel" minLength={10} maxLength={16} placeholder="03XX XXXXXXX" value={form.phone} onChange={setF('phone')} autoComplete="tel" /></div>
              <div><label className="label" htmlFor="bt">Team name</label><input id="bt" className="input" maxLength={120} value={form.team_name} onChange={setF('team_name')} /></div>
              <div><label className="label" htmlFor="bpl">Players</label><input id="bpl" className="input" type="number" min={1} max={(sport?.max_players_per_side || 8) * 2} value={form.players} onChange={setF('players')} placeholder={`Up to ${(sport?.max_players_per_side || 8) * 2}`} /></div>
              <fieldset className="sm:col-span-2">
                <legend className="label">Payment</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cfg.allow_pay_at_venue !== false && (
                    <label className={`cursor-pointer rounded-xl border p-4 ${form.payment_method === 'venue' ? 'border-pitch bg-pitch/10' : 'border-white/15'}`}>
                      <input type="radio" name="pm" className="sr-only" checked={form.payment_method === 'venue'} onChange={() => setForm({ ...form, payment_method: 'venue' })} />
                      <p className="font-semibold">Pay at venue</p><p className="text-xs text-white/60">Pay cash when you arrive.</p>
                    </label>
                  )}
                  {cfg.allow_advance !== false && (
                    <label className={`cursor-pointer rounded-xl border p-4 ${form.payment_method === 'advance' ? 'border-pitch bg-pitch/10' : 'border-white/15'}`}>
                      <input type="radio" name="pm" className="sr-only" checked={form.payment_method === 'advance'} onChange={() => setForm({ ...form, payment_method: 'advance' })} />
                      <p className="font-semibold">Advance payment</p><p className="text-xs text-white/60">JazzCash / EasyPaisa + screenshot.</p>
                    </label>
                  )}
                </div>
              </fieldset>
              {form.payment_method === 'advance' && (
                <div className="rounded-xl border border-white/10 bg-coal-700 p-4 sm:col-span-2">
                  <div className="mb-2 flex items-center gap-2"><p className="font-semibold">Send the advance{total ? ` of ${pkr(advance)} (${cfg.advance_percent}%)` : ''}</p></div>
                  <p className="text-sm text-white/65">{pay.instructions}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg bg-coal-800 p-3 text-sm"><p className="text-xs uppercase text-white/50">JazzCash</p><p className="font-semibold">{pay.jazzcash_number}</p><p className="text-white/60">{pay.jazzcash_title}</p></div>
                    <div className="rounded-lg bg-coal-800 p-3 text-sm"><p className="text-xs uppercase text-white/50">EasyPaisa</p><p className="font-semibold">{pay.easypaisa_number}</p><p className="text-white/60">{pay.easypaisa_title}</p></div>
                  </div>
                  <label className="label mt-4" htmlFor="shot">Payment screenshot (JPG/PNG/WEBP, max 5 MB) *</label>
                  <input id="shot" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setShot(e.target.files?.[0] || null)} className="block w-full text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-pitch file:px-3 file:py-2 file:font-semibold file:text-coal" />
                  <p className="mt-2 text-xs text-white/45">We never ask for card numbers or wallet PINs on this site.</p>
                </div>
              )}
            </form>
          </Step>
        </div>

        {/* SUMMARY */}
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="card">
            <h2 className="text-2xl font-bold">Summary</h2>
            <dl className="mt-4 grid gap-2 text-sm">
              <div className="flex justify-between"><dt className="text-white/50">Sport</dt><dd>{sport?.name || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-white/50">Date</dt><dd>{date ? niceDate(date, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-white/50">Time</dt><dd>{chosen.length ? `${fmtTime(sel[0])} - ${fmtTime(sel[sel.length - 1] + step)}` : '-'}</dd></div>
            </dl>
            {chosen.length > 0 && (
              <ul className="mt-4 grid gap-1 border-t border-white/10 pt-3 text-sm">
                {chosen.map((s) => <li key={s.start_min} className="flex justify-between text-white/70"><span>{s.label} {s.is_peak && <span className="text-pitch">· peak</span>}</span><span>{pkr(s.price)}</span></li>)}
              </ul>
            )}
            <div className="mt-4 flex items-end justify-between border-t border-white/10 pt-4">
              <span className="text-white/60">Total</span>
              <span className="font-display text-4xl font-extrabold text-pitch">{pkr(total)}</span>
            </div>
            {cfg.pricing_is_sample && <p className="mt-2 text-xs text-amber-200/70">Sample rates - final prices to be confirmed by Play Zone.</p>}
            <div className="mt-4 grid gap-3">
              <Alert>{error}</Alert>
              <button type="submit" form="book-form" disabled={submitting || !chosen.length} className="btn-primary w-full text-lg">
                {submitting ? <><Spinner /> Booking…</> : 'Confirm booking'}
              </button>
              <p className="text-center text-xs text-white/45">By booking you agree to the <Link to="/policy" className="underline">booking policy</Link>.</p>
            </div>
          </div>
        </aside>
      </div>
    </>
  )
}
