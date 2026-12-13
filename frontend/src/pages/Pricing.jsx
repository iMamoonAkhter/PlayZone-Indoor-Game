import { Link } from 'react-router-dom'
import { pkr } from '../lib/api'
import { useSite } from '../lib/site'
import { Icon, PageHero } from '../components/ui'

export default function Pricing() {
  const { site } = useSite()
  const cfg = site?.booking || {}
  return (
    <>
      <PageHero eyebrow="Pricing" title="Rate card & deals" image="/images/gallery-2.jpg">
        Hourly rates by time band. The booking page applies the right rate to every slot automatically.
      </PageHero>
      <div className="container-pz py-10">
        {cfg.pricing_is_sample && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
            These are sample rates for the proposal. Play Zone will confirm final prices, which can be changed any time from the admin panel.
          </div>
        )}
        {(site?.sports || []).map((s) => (
          <section key={s.slug} className="mb-10">
            <h2 className="mb-4 text-3xl font-extrabold">{s.name}</h2>
            <div className="overflow-hidden rounded-2xl border border-white/10">
              <table className="table-pz">
                <thead className="bg-coal-700"><tr><th>Time band</th><th>Hours</th><th>Days</th><th className="text-right">Per hour</th></tr></thead>
                <tbody>
                  {(site.bands[s.slug] || []).map((b) => (
                    <tr key={b.id} className="bg-coal-800">
                      <td className="font-semibold">{b.name} {b.is_peak && <span className="chip ml-2">Peak</span>}</td>
                      <td>{b.label}</td>
                      <td className="capitalize">{b.days === 'all' ? 'Every day' : b.days}</td>
                      <td className="text-right font-display text-2xl font-bold text-pitch">{pkr(b.price_per_hour)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-white/55">Slots are {cfg.slot_minutes || 60} minutes · up to {s.max_players_per_side} players per side · book up to {cfg.max_slots_per_booking || 4} consecutive slots online.</p>
          </section>
        ))}

        <h2 className="mb-4 text-3xl font-extrabold">Deals</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {(site?.deals || []).map((d) => (
            <div key={d.id} className="card">
              {d.badge && <span className="chip">{d.badge}</span>}
              <h3 className="mt-3 text-2xl font-bold">{d.title}</h3>
              <p className="mt-1 text-sm text-white/65">{d.description}</p>
            </div>
          ))}
          {!site?.deals?.length && <p className="text-white/60">No active deals right now.</p>}
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link to="/book" className="btn-primary">Book a Slot <Icon name="arrow" /></Link>
          <Link to="/corporate" className="btn-ghost">Corporate packages</Link>
        </div>
      </div>
    </>
  )
}
