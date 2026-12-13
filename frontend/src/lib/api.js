import axios from 'axios'

export const API_BASE = import.meta.env.VITE_API_URL || ''
const TOKEN_KEY = 'pz_admin_token'

export const api = axios.create({ baseURL: `${API_BASE}/api`, timeout: 30000 })

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY),
  set: (token, remember) => {
    tokenStore.clear()
    ;(remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token)
  },
  clear: () => { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY) },
}

api.interceptors.request.use((config) => {
  const t = tokenStore.get()
  if (t && config.url?.startsWith('/admin')) config.headers.Authorization = `Bearer ${t}`
  return config
})

// Auto-logout when the token expires: any 401 from an admin route sends you back to the login page.
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const url = err.config?.url || ''
    if (err.response?.status === 401 && url.startsWith('/admin') && !url.startsWith('/admin/auth/login')) {
      tokenStore.clear()
      const back = encodeURIComponent(window.location.pathname + window.location.search)
      if (!window.location.pathname.startsWith('/admin/login')) window.location.assign(`/admin/login?next=${back}&expired=1`)
    }
    return Promise.reject(err)
  },
)

export const errMsg = (e, fallback = 'Something went wrong. Please try again.') => {
  const d = e?.response?.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d) && d[0]?.msg) return d[0].msg.replace(/^Value error, /, '')
  if (e?.code === 'ECONNABORTED') return 'The server took too long to respond.'
  if (!e?.response) return 'Cannot reach the server. Is the backend running?'
  return fallback
}

export const img = (url) => (url?.startsWith('/uploads/') ? `${API_BASE}${url}` : url)

export const pkr = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK')}`

export const fmtTime = (min) => {
  const m = ((min % 1440) + 1440) % 1440
  const h = Math.floor(m / 60), mm = m % 60
  const h12 = h % 12 || 12
  return `${h12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`
}

export const todayKarachi = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date())

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const niceDate = (iso, opts = { weekday: 'short', day: '2-digit', month: 'short' }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' })
