import { useEffect, useState } from 'react'
import { api, errMsg } from '../../lib/api'
import { useSite } from '../../lib/site'
import { Alert, Icon, Spinner } from '../../components/ui'
import { notify } from '../../lib/toast'

/** Edits one settings group (business / booking / payment / content / policy). */
export function SettingsForm({ group, title, fields, initial, onSaved }) {
  const [v, setV] = useState(initial || {})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const { reload } = useSite()
  useEffect(() => setV(initial || {}), [initial])
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('')
    try {
      const body = {}
      fields.forEach((f) => { body[f.key] = f.type === 'number' ? Number(v[f.key]) : v[f.key] })
      const r = await api.put(`/admin/settings/${group}`, body)
      setV(r.data); setMsg('Saved. The website and chatbot now use the new values.'); notify.success('Settings saved.'); reload(); onSaved?.(r.data)
    } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="card grid gap-4 sm:grid-cols-2">
      {title && <h2 className="text-2xl font-bold sm:col-span-2">{title}</h2>}
      {fields.map((f) => (
        <div key={f.key} className={f.wide || f.type === 'textarea' || f.type === 'list' ? 'sm:col-span-2' : ''}>
          {f.type === 'checkbox' ? (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-pitch" checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} /> {f.label}</label>
          ) : f.type === 'list' ? (
            <ListEditor label={f.label} items={v[f.key] || []} keys={f.keys} onChange={(items) => setV({ ...v, [f.key]: items })} />
          ) : (
            <>
              <label className="label" htmlFor={`${group}-${f.key}`}>{f.label}</label>
              {f.type === 'textarea' ? <textarea id={`${group}-${f.key}`} rows={f.rows || 3} className="input" value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
                : f.type === 'select' ? <select id={`${group}-${f.key}`} className="input" value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: Number.isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value) })}>{f.options.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}</select>
                  : <input id={`${group}-${f.key}`} type={f.type || 'text'} step={f.step} className="input" value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
              {f.help && <p className="mt-1 text-xs text-white/45">{f.help}</p>}
            </>
          )}
        </div>
      ))}
      <div className="grid gap-3 sm:col-span-2">
        {msg && <Alert kind="success">{msg}</Alert>}<Alert>{err}</Alert>
        <button className="btn-primary w-full sm:w-auto sm:justify-self-start" disabled={busy}>{busy ? <Spinner /> : 'Save changes'}</button>
      </div>
    </form>
  )
}

function ListEditor({ label, items, keys, onChange }) {
  const [k1, k2] = keys
  const upd = (i, k, val) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: val } : it)))
  return (
    <div>
      <p className="label">{label}</p>
      <div className="grid gap-2">
        {items.map((it, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-white/10 p-3 sm:grid-cols-[200px_1fr_auto]">
            <input className="input py-2" value={it[k1] || ''} onChange={(e) => upd(i, k1, e.target.value)} placeholder="Title" aria-label="Title" />
            <input className="input py-2" value={it[k2] || ''} onChange={(e) => upd(i, k2, e.target.value)} placeholder="Text" aria-label="Text" />
            <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="trash" className="h-4 w-4" /></button>
          </div>
        ))}
        <button type="button" className="btn-ghost btn-sm justify-self-start" onClick={() => onChange([...items, { [k1]: '', [k2]: '' }])}><Icon name="plus" className="h-4 w-4" /> Add</button>
      </div>
    </div>
  )
}

/** Minimal CRUD table used for time bands, deals, sports, FAQs. */
export function CrudTable({ title, endpoint, columns, fields, blank, canDelete = true, onChange, help }) {
  const [rows, setRows] = useState([])
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const { reload } = useSite()
  const load = () => api.get(endpoint).then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e)))
  useEffect(() => { load() }, [endpoint]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const body = { ...edit }
    fields.forEach((f) => { if (f.type === 'number') body[f.key] = body[f.key] === '' || body[f.key] == null ? null : Number(body[f.key]) })
    try {
      if (edit.id) await api.put(`${endpoint}/${edit.id}`, body); else await api.post(endpoint, body)
      notify.success(edit.id ? 'Changes saved.' : 'Item added.')
      setEdit(null); load(); reload(); onChange?.()
    } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false) }
  }
  const del = async (r) => { if (!window.confirm('Delete this item?')) return; try { await api.delete(`${endpoint}/${r.id}`); notify.success('Item deleted.'); load(); reload(); onChange?.() } catch (e) { notify.error(e) } }
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">{title}</h2>
        <button className="btn-primary btn-sm" onClick={() => setEdit({ ...blank })}><Icon name="plus" className="h-4 w-4" /> Add</button>
      </div>
      {help && <p className="mb-3 text-sm text-white/55">{help}</p>}
      <Alert>{err}</Alert>
      <div className="overflow-x-auto">
        <table className="table-pz">
          <thead><tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                {columns.map((c) => <td key={c.label}>{c.render ? c.render(r) : r[c.key]}</td>)}
                <td className="whitespace-nowrap text-right">
                  <button className="rounded-lg p-1.5 text-white/60 hover:text-pitch" onClick={() => setEdit({ ...r })} aria-label="Edit"><Icon name="edit" className="h-4 w-4" /></button>
                  {canDelete && <button className="rounded-lg p-1.5 text-white/60 hover:text-red-400" onClick={() => del(r)} aria-label="Delete"><Icon name="trash" className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={columns.length + 1} className="py-6 text-center text-white/45">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setEdit(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="card grid max-h-[90vh] w-full max-w-lg gap-4 overflow-y-auto">
            <h3 className="text-2xl font-bold">{edit.id ? 'Edit' : 'Add'} {title.toLowerCase().replace(/s$/, '')}</h3>
            {fields.map((f) => (
              <div key={f.key}>
                {f.type === 'checkbox' ? (
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-pitch" checked={!!edit[f.key]} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.checked })} /> {f.label}</label>
                ) : (
                  <>
                    <label className="label">{f.label}</label>
                    {f.type === 'textarea' ? <textarea rows={4} className="input" required={f.required} value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                      : f.type === 'select' ? <select className="input" value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value === '' ? null : (f.numeric ? Number(e.target.value) : e.target.value) })}>{f.options.map(([val, lab]) => <option key={String(val)} value={val ?? ''}>{lab}</option>)}</select>
                        : <input type={f.type || 'text'} className="input" required={f.required} min={f.min} max={f.max} value={edit[f.key] ?? ''} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />}
                    {f.help && <p className="mt-1 text-xs text-white/45">{f.help}</p>}
                  </>
                )}
              </div>
            ))}
            <Alert>{err}</Alert>
            <div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save'}</button><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </div>
      )}
    </section>
  )
}
