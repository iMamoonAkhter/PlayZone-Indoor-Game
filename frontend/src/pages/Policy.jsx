import { Link } from 'react-router-dom'
import { useSite } from '../lib/site'
import { Icon, PageHero } from '../components/ui'

const strip = (t = '') => t.replace(/^SAMPLE:\s*/, '')

export default function Policy() {
  const { site } = useSite()
  const p = site?.policy || {}
  const blocks = [
    ['money', 'Advance payment', p.advance],
    ['calendar', 'Cancellation', p.cancellation],
    ['shield', 'Refunds', p.refund],
    ['check', 'Arena rules', p.rules],
  ]
  return (
    <>
      <PageHero eyebrow="Booking policy" title="Clear rules, no surprises" image="/images/gallery-5.jpg">
        Advance, cancellation and refund rules in plain words - so everyone knows where they stand before they play.
      </PageHero>
      <div className="container-pz max-w-4xl py-10">
        {p.is_sample && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
            This is a sample policy for the proposal. Play Zone will confirm the final wording, which can be edited from the admin panel.
          </div>
        )}
        <div className="grid gap-4">
          {blocks.map(([icon, title, text]) => text && (
            <section key={title} className={`card ${title === 'Refunds' ? 'border-pitch/40' : ''}`}>
              <h2 className="flex items-center gap-3 text-3xl font-extrabold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-pitch/10 text-pitch"><Icon name={icon} /></span>{title}</h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-white/80">{strip(text)}</p>
            </section>
          ))}
        </div>
        <div className="mt-8 card flex flex-wrap items-center justify-between gap-4">
          <p className="text-white/80">Need to cancel or reschedule? Call us with your booking reference.</p>
          <div className="flex gap-3"><a href={`tel:${site?.business?.phone_tel}`} className="btn-primary btn-sm"><Icon name="phone" className="h-4 w-4" /> {site?.business?.phone}</a><Link to="/my-booking" className="btn-ghost btn-sm">My Booking</Link></div>
        </div>
      </div>
    </>
  )
}
