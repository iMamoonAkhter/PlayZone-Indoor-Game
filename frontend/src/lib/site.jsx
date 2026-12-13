import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'

const SiteCtx = createContext(null)

export function SiteProvider({ children }) {
  const [site, setSite] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => {
    api.get('/site').then((r) => { setSite(r.data); setError(null) }).catch((e) => setError(e))
  }, [])
  useEffect(() => { load() }, [load])
  return <SiteCtx.Provider value={{ site, error, reload: load }}>{children}</SiteCtx.Provider>
}

export const useSite = () => useContext(SiteCtx)
