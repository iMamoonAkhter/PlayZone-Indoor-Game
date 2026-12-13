import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { Logo } from '../../components/PublicLayout'
import { Icon } from '../../components/ui'
import { notify } from '../../lib/toast'

const LINKS = [
  ['/admin', 'Dashboard', 'grid', false],
  ['/admin/bookings', 'Bookings', 'book', false],
  ['/admin/calendar', 'Slot calendar', 'calendar', false],
  ['/admin/enquiries', 'Enquiries', 'inbox', false],
  ['/admin/pricing', 'Pricing & sports', 'money', true],
  ['/admin/content', 'Content & settings', 'image', true],
  ['/admin/knowledge', 'Chatbot knowledge', 'brain', true],
  ['/admin/chat-logs', 'Chat conversations', 'chat', true],
  ['/admin/staff', 'Staff accounts', 'users', true],
]

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const [counts, setCounts] = useState({ new: 0, pending: 0 })
  const [open, setOpen] = useState(false)
  const prevNew = useRef(null)
  const loc = useLocation()
  const nav = useNavigate()
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => { document.title = 'Admin | Play Zone' }, [])

  // New-booking counter, refreshed every 30 seconds
  useEffect(() => {
    let alive = true
    const tick = () => api.get('/admin/bookings/new-count').then((r) => {
      if (!alive) return
      if (prevNew.current !== null && r.data.new > prevNew.current) {
        const n = r.data.new - prevNew.current
        notify.info(`🔔 ${n} new booking${n > 1 ? 's' : ''}!`, { autoClose: 8000, onClick: () => nav('/admin/bookings') })
      }
      prevNew.current = r.data.new
      setCounts(r.data)
    }).catch(() => {})
    tick()
    const id = setInterval(tick, 30000)
    const onFocus = () => tick()
    window.addEventListener('pz-refresh-counts', onFocus)
    return () => { alive = false; clearInterval(id); window.removeEventListener('pz-refresh-counts', onFocus) }
  }, [])

  const doLogout = () => { logout(); notify.info('You have been logged out.', { autoClose: 2500 }); nav('/admin/login', { replace: true }) }
  const links = LINKS.filter(([, , , owner]) => !owner || user?.role === 'owner')

  const side = (
    <nav className="grid gap-1">
      {links.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-pitch text-coal' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>
          <Icon name={icon} className="h-[18px] w-[18px]" /> <span className="flex-1">{label}</span>
          {to === '/admin/bookings' && counts.new > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">{counts.new}</span>}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen bg-coal lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="hidden border-r border-white/10 bg-coal-800 p-4 lg:flex lg:min-h-screen lg:flex-col">
        <div className="mb-6 px-2"><Logo small /><p className="mt-1 text-xs uppercase tracking-widest text-white/40">Admin panel</p></div>
        {side}
        <div className="mt-auto border-t border-white/10 pt-4">
          <p className="truncate px-2 text-sm font-semibold">{user?.name || user?.email}</p>
          <p className="px-2 text-xs capitalize text-pitch">{user?.role}</p>
          <div className="mt-3 flex gap-2">
            <a href="/" target="_blank" rel="noreferrer" className="btn-ghost btn-sm flex-1">View site</a>
            <button onClick={doLogout} className="btn-ghost btn-sm" aria-label="Log out"><Icon name="logout" className="h-4 w-4" /> Logout</button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-coal/90 px-4 backdrop-blur lg:hidden">
          <Logo small />
          <div className="flex items-center gap-2">
            {counts.new > 0 && <NavLink to="/admin/bookings" className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold">{counts.new} new</NavLink>}
            <button onClick={() => setOpen(!open)} className="p-2" aria-label="Menu"><Icon name={open ? 'x' : 'menu'} /></button>
          </div>
        </header>
        {open && <div className="border-b border-white/10 bg-coal-800 p-3 lg:hidden">{side}<button onClick={doLogout} className="btn-ghost btn-sm mt-3 w-full"><Icon name="logout" className="h-4 w-4" /> Logout</button></div>}
        <main className="p-4 sm:p-6 lg:p-8"><Outlet context={{ counts }} /></main>
      </div>
    </div>
  )
}

export function AdminTitle({ title, children, sub }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-4xl font-extrabold">{title}</h1>{sub && <p className="text-sm text-white/55">{sub}</p>}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}
