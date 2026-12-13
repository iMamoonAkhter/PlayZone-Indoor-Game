import { useSite } from '../lib/site'
import { Icon, PageHero } from '../components/ui'
import { EnquiryForm } from './Corporate'

export default function Contact() {
  const { site } = useSite()
  const b = site?.business || {}
  return (
    <>
      <PageHero eyebrow="Contact" title="Talk to Play Zone" image="/images/gallery-3.jpg">We're open 24 hours, 7 days a week. The quickest way to reach us is a phone call.</PageHero>
      <div className="container-pz grid gap-6 py-10 lg:grid-cols-[1fr_1.2fr]">
        <div className="grid gap-4 self-start">
          <a href={`tel:${b.phone_tel}`} className="card flex items-center gap-4 transition hover:border-pitch/50">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-pitch text-coal"><Icon name="phone" /></span>
            <div><p className="text-sm text-white/50">Call us</p><p className="font-display text-3xl font-bold">{b.phone}</p></div>
          </a>
          <div className="card flex gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-pitch/10 text-pitch"><Icon name="pin" /></span><div><p className="text-sm text-white/50">Address</p><p>{b.address}</p><a href={b.map_link} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-pitch underline">Get directions</a></div></div>
          <div className="card flex gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-pitch/10 text-pitch"><Icon name="clock" /></span><div><p className="text-sm text-white/50">Hours</p><p>{b.hours_text}</p></div></div>
          <div className="card flex flex-wrap gap-3">
            <a href={b.instagram} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><Icon name="instagram" className="h-4 w-4" /> @playzonejt</a>
            <a href={b.facebook} target="_blank" rel="noreferrer" className="btn-ghost btn-sm"><Icon name="facebook" className="h-4 w-4" /> Facebook</a>
          </div>
        </div>
        <div className="grid gap-6">
          <div className="overflow-hidden rounded-2xl border border-white/10">
            {b.map_embed_url && <iframe title="Map to Play Zone" src={b.map_embed_url} className="h-72 w-full invert-[90%] hue-rotate-180" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
          </div>
          <div className="card"><h2 className="mb-4 text-3xl font-extrabold">Send a message</h2><EnquiryForm kind="contact" /></div>
        </div>
      </div>
    </>
  )
}
