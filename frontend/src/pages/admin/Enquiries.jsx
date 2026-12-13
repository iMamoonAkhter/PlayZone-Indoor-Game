import { useEffect, useState } from 'react'
import { api, errMsg } from '../../lib/api'
import { Alert, Icon, Spinner } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { notify } from '../../lib/toast'

export default function Enquiries() {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const load = () => api.get('/admin/enquiries').then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e)))
  useEffect(() => { load() }, [])
  const toggle = async (e) => { try { await api.patch(`/admin/enquiries/${e.id}`); notify.success(e.handled ? 'Marked as open.' : 'Marked as handled.'); load() } catch (err) { notify.error(err) } }
  return (
    <>
      <AdminTitle title="Enquiries" sub="Contact form and corporate / event enquiries." />
      <Alert>{err}</Alert>
      {!rows ? <div className="flex items-center gap-2 text-white/60"><Spinner /> Loading…</div> : rows.length === 0 ? <p className="card text-white/55">No enquiries yet.</p> : (
        <div className="grid gap-3">
          {rows.map((e) => (
            <div key={e.id} className={`card p-4 ${e.handled ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{e.name} {e.company && <span className="text-white/55">· {e.company}</span>} <span className={`ml-2 chip ${e.kind === 'corporate' ? '' : 'border-white/20 bg-white/5 text-white/70'}`}>{e.kind}</span></p>
                <span className="text-xs text-white/45">{new Date(e.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}</span>
              </div>
              <p className="mt-1 text-sm"><a href={`tel:${e.phone}`} className="inline-flex items-center gap-1 text-pitch underline"><Icon name="phone" className="h-4 w-4" />{e.phone}</a>{e.email && <> · <a className="underline" href={`mailto:${e.email}`}>{e.email}</a></>}</p>
              {(e.package || e.preferred_date) && <p className="mt-1 text-sm text-white/60">{e.package && `Package: ${e.package}`} {e.preferred_date && `· Date: ${e.preferred_date}`}</p>}
              {e.message && <p className="mt-2 whitespace-pre-line text-sm text-white/75">{e.message}</p>}
              <button onClick={() => toggle(e)} className="btn-ghost btn-sm mt-3">{e.handled ? 'Mark as open' : 'Mark handled'}</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
