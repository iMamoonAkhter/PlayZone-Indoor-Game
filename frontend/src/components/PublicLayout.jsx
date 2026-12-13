import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useSite } from '../lib/site'
import ChatWidget from './ChatWidget'
import { Icon } from './ui'

const NAV = [
  ['/', 'Home'], ['/pricing', 'Pricing'], ['/corporate', 'Corporate'], ['/gallery', 'Gallery'],
  ['/policy', 'Policy'], ['/contact', 'Contact'], ['/my-booking', 'My Booking'],
]

export function Logo({ small }) {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="Play Zone home">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-pitch text-coal">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="12" cy="12" r="8" /><path d="M6.5 9.5c3.5 2 7.5 2 11 0M6.5 14.5c3.5-2 7.5-2 11 0" strokeDasharray="2 2" /></svg>
      </span>
      <span className={`font-display font-extrabold uppercase leading-none ${small ? 'text-xl' : 'text-2xl'}`}>
        Play<span className="text-pitch">Zone</span>
      </span>
    </Link>
  )
}

function Header() {
  const { site } = useSite()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10)
    on(); window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const phone = site?.business?.phone || '0331 7776024'
  const tel = site?.business?.phone_tel || '+923317776024'
  return (
    <header className={`sticky top-0 z-40 transition ${scrolled ? 'bg-coal/90 shadow-lg shadow-black/30 backdrop-blur' : 'bg-coal/60 backdrop-blur-sm'}`}>
      <div className="container-pz flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'text-pitch' : 'text-white/75 hover:text-white'}`}>{label}</NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a href={`tel:${tel}`} className="hidden items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/80 hover:text-pitch md:flex" aria-label={`Call us on ${phone}`}>
            <Icon name="phone" className="h-4 w-4" /> Call us
          </a>
          <Link to="/book" className="btn-primary btn-sm sm:px-4 sm:py-2.5">Book a Slot</Link>
          <button className="rounded-lg p-2 text-white/80 lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
            <Icon name={open ? 'x' : 'menu'} className="h-6 w-6" />
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-white/10 bg-coal lg:hidden">
          <div className="container-pz grid gap-1 py-3">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded-lg px-3 py-3 font-medium ${isActive ? 'bg-pitch/10 text-pitch' : 'text-white/85'}`}>{label}</NavLink>
            ))}
            <a href={`tel:${tel}`} className="rounded-lg px-3 py-3 font-medium text-white/85">Call us · {phone}</a>
          </div>
        </nav>
      )}
    </header>
  )
}

function Footer() {
  const { site } = useSite()
  const b = site?.business
  return (
    <footer className="mt-20 border-t border-white/10 bg-coal-800">
      <div className="container-pz grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo small />
          <p className="mt-3 text-sm leading-relaxed text-white/60">{site?.content?.footer_about || b?.tagline || "Lahore's highest Indoor Playground Cricket"}</p>
          <div className="mt-4 flex gap-3">
            <a href={b?.instagram} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 p-2 hover:border-pitch hover:text-pitch" aria-label="Instagram"><Icon name="instagram" className="h-5 w-5" /></a>
            <a href={b?.facebook} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 p-2 hover:border-pitch hover:text-pitch" aria-label="Facebook"><Icon name="facebook" className="h-5 w-5" /></a>
          </div>
        </div>
        <div>
          <h4 className="mb-3 text-lg font-bold">Visit</h4>
          <p className="text-sm text-white/70">{b?.address}</p>
          <p className="mt-2 text-sm text-white/70">{b?.hours_text}</p>
        </div>
        <div>
          <h4 className="mb-3 text-lg font-bold">Quick links</h4>
          <ul className="grid gap-1.5 text-sm text-white/70">
            <li><Link className="hover:text-pitch" to="/book">Book a Slot</Link></li>
            <li><Link className="hover:text-pitch" to="/my-booking">Check my booking</Link></li>
            <li><Link className="hover:text-pitch" to="/pricing">Pricing & deals</Link></li>
            <li><Link className="hover:text-pitch" to="/policy">Booking & refund policy</Link></li>
            <li><Link className="hover:text-pitch" to="/credits">Photo credits</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="mb-3 text-lg font-bold">Call us</h4>
          <a href={`tel:${b?.phone_tel || '+923317776024'}`} className="font-display text-3xl font-bold text-pitch">{b?.phone || '0331 7776024'}</a>
          <p className="mt-2 text-sm text-white/60">Open 24 hours, 7 days a week.</p>
        </div>
      </div>
      <div className="border-t border-white/5 py-5 text-center text-xs text-white/40">
        © {new Date().getFullYear()} Play Zone, Johar Town, Lahore · Stock photos from <Link to="/credits" className="underline hover:text-pitch">Unsplash</Link> · Prices and policies marked “sample” are placeholders until confirmed.
      </div>
    </footer>
  )
}

export default function PublicLayout() {
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1"><Outlet /></main>
      <Footer />
      <ChatWidget />
    </div>
  )
}
