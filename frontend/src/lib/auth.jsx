import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api, tokenStore } from './api'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setUser(null); setReady(true); return }
    try { const r = await api.get('/admin/auth/me'); setUser(r.data) } catch { setUser(null) } finally { setReady(true) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const login = async (email, password, remember) => {
    const r = await api.post('/admin/auth/login', { email, password, remember })
    tokenStore.set(r.data.token, remember)
    setUser(r.data.user)
    return r.data.user
  }
  const logout = () => { tokenStore.clear(); setUser(null) }
  return <AuthCtx.Provider value={{ user, ready, login, logout }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)

export function RequireAuth({ children, owner = false }) {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <div className="grid min-h-screen place-items-center text-white/60">Loading…</div>
  if (!user) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (owner && user.role !== 'owner') return <Navigate to="/admin" replace />
  return children
}
