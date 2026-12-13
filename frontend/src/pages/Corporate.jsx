import { useState } from 'react'
import { api, errMsg } from '../lib/api'
import { useSite } from '../lib/site'
import { Alert, Icon, PageHero, Spinner } from '../components/ui'
import { notify } from '../lib/toast'

export function EnquiryForm({ kind = 'contact', packages = [] }) {
  const empty = { name: '', phone: '', email: '', company: '', package: '', preferred_date: '', message: '' }
  const [f, setF] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await api.post('/enquiries', { ...f, kind }); setOk(true); setF(empty); notify.success('Message sent! Play Zone will call you back soon.') } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }
  if (ok) return <Alert kind="success">Thanks! Your message has been sent. Play Zone will call you back soon. <button className="ml-2 underline" onClick={() => setOk(false)}>Send another</button></Alert>
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <div><label className="label" htmlFor={`${kind}-n`}>Name *</label><input id={`${kind}-n`} className="input" required minLength={2} value={f.name} onChange={set('name')} /></div>
      <div><label className="label" htmlFor={`${kind}-p`}>Phone *</label><input id={`${kind}-p`} className="input" required minLength={7} inputMode="tel" value={f.phone} onChange={set('phone')} /></div>
      <div><label className="label" htmlFor={`${kind}-e`}>Email</label><input id={`${kind}-e`} type="email" className="input" value={f.email} onChange={set('email')} /></div>
      {kind === 'corporate' ? (
        <div><label className="label" htmlFor={`${kind}-c`}>Company / team</label><input id={`${kind}-c`} className="input" value={f.company} onChange={set('company')} /></div>
      ) : <div className="hidden sm:block" />}
      {kind === 'corporate' && (
        <>
          <div><label className="label" htmlFor={`${kind}-pk`}>Package</label>
            <select id={`${kind}-pk`} className="input" value={f.package} onChange={set('package')}>
              <option value="">Not sure yet</option>{packages.map((p) => <option key={p.name}>{p.name}</option>)}
            </select></div>
          <div><label className="label" htmlFor={`${kind}-d`}>Preferred date</label><input id={`${kind}-d`} type="date" className="input" value={f.preferred_date} onChange={set('preferred_date')} /></div>
        </>
      )}
      <div className="sm:col-span-2"><label className="label" htmlFor={`${kind}-m`}>Message</label><textarea id={`${kind}-m`} rows={4} className="input" maxLength={3000} value={f.message} onChange={set('message')} placeholder={kind === 'corporate' ? 'Number of players/teams, timings, anything else…' : 'How can we help?'} /></div>
      <div className="sm:col-span-2 grid gap-3"><Alert>{err}</Alert><button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? <><Spinner /> Sending…</> : 'Send enquiry'}</button></div>
    </form>
  )
}

export default function Corporate() {
  const { site } = useSite()
  const pk = site?.content?.corporate_packages || []
  return (
    <>
      <PageHero eyebrow="Corporate & events" title="Office leagues & tournaments" image="/images/gallery-6.jpg">
        Team-building nights, company leagues and weekend knockouts - indoors, any hour, in Johar Town.
      </PageHero>
      <div className="container-pz py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {pk.map((p, i) => (
            <div key={p.name} className="card transition hover:-translate-y-1 hover:border-pitch/40">
              <div className="flex items-center justify-between"><span className="grid h-11 w-11 place-items-center rounded-xl bg-pitch/10 text-pitch"><Icon name={['users', 'trophy', 'calendar'][i % 3]} /></span></div>
              <h3 className="mt-4 text-2xl font-bold">{p.name}</h3>
              <p className="mt-1 text-sm text-white/65">{p.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <h2 className="section-title">Plan your event</h2>
            <p className="mt-3 text-white/70">Tell us your team size and preferred dates. Play Zone will call you with availability and a quote. Prefer to talk? Call <a className="text-pitch" href={`tel:${site?.business?.phone_tel}`}>{site?.business?.phone}</a>.</p>
            <ul className="mt-6 grid gap-3 text-white/80">
              {['Fully indoor - weather never cancels your event', 'Open 24/7 - schedule after office hours', 'Consecutive slots held for your group'].map((t) => (
                <li key={t} className="flex gap-3"><Icon name="check" className="h-5 w-5 text-pitch" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="card"><EnquiryForm kind="corporate" packages={pk} /></div>
        </div>
      </div>
    </>
  )
}
