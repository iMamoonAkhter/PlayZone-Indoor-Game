import { Link } from 'react-router-dom'
import { img, pkr } from '../lib/api'
import { useSite } from '../lib/site'
import { Icon } from '../components/ui'

const WHY_ICONS = ['roof', 'moon', 'grass', 'net']
const OFFER_ICONS = ['bolt', 'users', 'trophy', 'moon']

export default function Home() {
  const { site } = useSite()
  const c = site?.content, b = site?.business
  const sport = site?.sports?.[0]
  const bands = (sport && site?.bands?.[sport.slug]) || []
  return (
    <>
      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <img src={img(c?.hero_image) || '/images/hero.jpg'} alt="Indoor cricket batter" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-coal via-coal/85 to-coal/30" />
        <div className="absolute inset-0 -z-10 turf-lines opacity-60" />
        <div className="container-pz flex min-h-[82vh] flex-col justify-center py-20">
          <span className="chip mb-5 w-fit reveal"><span className="mr-2 h-2 w-2 rounded-full bg-pitch" /> Open now · 24 hours, 7 days</span>
          <h1 className="reveal max-w-3xl font-display text-6xl font-extrabold uppercase leading-[.9] sm:text-7xl lg:text-8xl" style={{ animationDelay: '.05s' }}>
            {c?.hero_title || "Lahore's Highest Indoor Cricket Arena"}
          </h1>
          <p className="reveal mt-6 max-w-xl text-lg text-white/80" style={{ animationDelay: '.15s' }}>{c?.hero_subtitle}</p>
          <div className="reveal mt-8 flex flex-wrap gap-3" style={{ animationDelay: '.25s' }}>
            <Link to="/book" className="btn-primary text-lg">Book Now <Icon name="arrow" /></Link>
            <a href={`tel:${b?.phone_tel || '+923317776024'}`} className="btn-ghost text-lg"><Icon name="phone" /> Call {b?.phone || '0331 7776024'}</a>
          </div>
          <div className="reveal mt-10 flex flex-wrap items-center gap-6 text-sm text-white/70" style={{ animationDelay: '.35s' }}>
            <span className="flex items-center gap-2"><Icon name="pin" className="h-4 w-4 text-pitch" /> Block L, Johar Town</span>
            <span className="flex items-center gap-2"><Icon name="star" className="h-4 w-4 text-pitch" /> Google rating {b?.google_rating ?? 4.1} ({b?.google_reviews ?? 31} reviews)</span>
          </div>
        </div>
      </section>

      {/* OFFERS */}
      <section className="container-pz py-20">
        <p className="eyebrow">What we offer</p>
        <h2 className="section-title">Cricket, any hour you want</h2>
        <p className="mt-3 max-w-2xl text-white/70">{c?.about}</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(c?.offers || []).map((o, i) => (
            <div key={o.title} className="card group transition hover:-translate-y-1 hover:border-pitch/40">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-pitch/10 text-pitch transition group-hover:bg-pitch group-hover:text-coal"><Icon name={OFFER_ICONS[i % 4]} /></span>
              <h3 className="mt-4 text-2xl font-bold">{o.title}</h3>
              <p className="mt-1 text-sm text-white/65">{o.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* WHY */}
      <section className="relative overflow-hidden border-y border-white/10 bg-coal-800">
        <div className="container-pz grid items-center gap-12 py-20 lg:grid-cols-2">
          <div className="relative">
            <img src="/images/about.jpg" alt="Batter at the crease indoors" className="aspect-[4/5] w-full rounded-3xl object-cover sm:aspect-[4/3] lg:aspect-[4/5]" loading="lazy" />
            <div className="absolute -bottom-5 -right-2 rounded-2xl border border-pitch/40 bg-coal px-5 py-4 shadow-xl sm:right-6">
              <p className="font-display text-4xl font-extrabold text-pitch">24/7</p>
              <p className="text-xs uppercase tracking-widest text-white/60">Every day of the year</p>
            </div>
          </div>
          <div>
            <p className="eyebrow">Why Play Zone</p>
            <h2 className="section-title">Built for serious fun</h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {(c?.why || []).map((w, i) => (
                <div key={w.title} className="flex gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-pitch text-coal"><Icon name={WHY_ICONS[i % 4]} /></span>
                  <div><h3 className="text-xl font-bold">{w.title}</h3><p className="text-sm text-white/65">{w.text}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* PRICE PREVIEW */}
      <section className="container-pz py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Pricing</p>
            <h2 className="section-title">Simple hourly rates</h2>
          </div>
          
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {bands.map((band) => (
            <div key={band.id} className={`card relative overflow-hidden ${band.is_peak ? 'border-pitch/50' : ''}`}>
              {band.is_peak && <span className="absolute right-4 top-4 chip">Peak</span>}
              <p className="text-sm uppercase tracking-widest text-white/50">{band.name}</p>
              <p className="mt-1 text-white/70">{band.label}{band.days !== 'all' ? ` · ${band.days}` : ''}</p>
              <p className="mt-4 font-display text-5xl font-extrabold">{pkr(band.price_per_hour)}<span className="text-lg font-semibold text-white/50"> / hour</span></p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/pricing" className="btn-ghost">Full rate card & deals</Link>
          <Link to="/book" className="btn-primary">Check free slots</Link>
        </div>
      </section>

      {/* LOCATION */}
      <section className="container-pz pb-8">
        <div className="grid overflow-hidden rounded-3xl border border-white/10 bg-coal-800 lg:grid-cols-5">
          <div className="p-8 lg:col-span-2">
            <p className="eyebrow">Find us</p>
            <h2 className="section-title">Johar Town, Lahore</h2>
            <p className="mt-4 flex gap-3 text-white/80"><Icon name="pin" className="mt-0.5 h-5 w-5 shrink-0 text-pitch" />{b?.address}</p>
            <p className="mt-3 flex gap-3 text-white/80"><Icon name="clock" className="mt-0.5 h-5 w-5 shrink-0 text-pitch" />{b?.hours_text}</p>
            <p className="mt-3 flex gap-3 text-white/80"><Icon name="phone" className="mt-0.5 h-5 w-5 shrink-0 text-pitch" /><a className="hover:text-pitch" href={`tel:${b?.phone_tel}`}>{b?.phone}</a></p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={b?.map_link} target="_blank" rel="noreferrer" className="btn-primary btn-sm">Get directions</a>
              <a href={b?.instagram} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><Icon name="instagram" className="h-4 w-4" /> Instagram</a>
              <a href={b?.facebook} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><Icon name="facebook" className="h-4 w-4" /> Facebook</a>
            </div>
          </div>
          <div className="min-h-[320px] lg:col-span-3">
            {b?.map_embed_url && <iframe title="Play Zone on Google Maps" src={b.map_embed_url} className="h-full min-h-[320px] w-full grayscale-[40%] invert-[90%] hue-rotate-180" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
          </div>
        </div>
      </section>
    </>
  )
}
