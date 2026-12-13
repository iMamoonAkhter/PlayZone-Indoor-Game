import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { errMsg } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { Logo } from '../../components/PublicLayout'
import { Alert, Icon, Spinner } from '../../components/ui'
import { notify } from '../../lib/toast'

export default function Login() {
  const { user, ready, login } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const next = params.get('next')?.startsWith('/admin') ? params.get('next') : '/admin'
  useEffect(() => { document.title = 'Admin login | Play Zone' }, [])

  if (ready && user) return <Navigate to={next} replace />

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await login(email, password, remember); notify.success('Welcome back!', { autoClose: 2000 }); nav(next, { replace: true }) } catch (e2) {
      notify.error(e2?.response?.status === 429 ? 'Too many login attempts. Please wait a minute.' : errMsg(e2, 'Login failed'))
      setErr(e2?.response?.status === 429 ? 'Too many login attempts. Please wait a minute and try again.' : errMsg(e2, 'Login failed'))
    } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-coal turf-lines p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <form onSubmit={submit} className="card grid gap-4 shadow-2xl">
          <div>
            <h1 className="text-3xl font-extrabold">Admin sign in</h1>
            <p className="text-sm text-white/55">Play Zone staff and owner only.</p>
          </div>
          {params.get('expired') && <Alert kind="warn">Your session expired. Please sign in again.</Alert>}
          <div><label className="label" htmlFor="em">Email</label><input id="em" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
          <div>
            <label className="label" htmlFor="pw">Password</label>
            <div className="relative">
              <input id="pw" type={show ? 'text' : 'password'} autoComplete="current-password" required className="input pr-12" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 grid w-12 place-items-center text-white/50 hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>
                <Icon name={show ? 'eyeOff' : 'eye'} />
              </button>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-white/70"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-pitch" /> Remember me on this device</label>
          <Alert>{err}</Alert>
          <button className="btn-primary w-full" disabled={busy}>{busy ? <><Spinner /> Signing in…</> : <><Icon name="lock" className="h-4 w-4" /> Sign in</>}</button>
          <a href="/" className="text-center text-sm text-white/50 hover:text-pitch">← Back to website</a>
        </form>
      </div>
    </div>
  )
}
