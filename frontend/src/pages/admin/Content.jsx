import { useEffect, useState } from 'react'
import { api, errMsg, img } from '../../lib/api'
import { useSite } from '../../lib/site'
import { Alert, Icon, Spinner } from '../../components/ui'
import { AdminTitle } from './AdminLayout'
import { SettingsForm } from './forms'
import { notify } from '../../lib/toast'

const TABS = ['Homepage', 'Gallery', 'Policy', 'Contact details', 'Payment accounts']

function Gallery({ onHero }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [caption, setCaption] = useState('')
  const { reload } = useSite()
  const load = () => api.get('/admin/gallery').then((r) => setItems(r.data))
  useEffect(() => { load() }, [])
  const upload = async (file) => {
    if (!file) return
    const fd = new FormData(); fd.append('file', file); fd.append('caption', caption)
    setBusy(true); setErr('')
    try { await api.post('/admin/gallery', fd); notify.success('Photo added to the gallery.'); setCaption(''); load(); reload() } catch (e) { setErr(errMsg(e)); notify.error(e) } finally { setBusy(false) }
  }
  const del = async (g) => { if (!window.confirm('Remove this photo from the gallery?')) return; try { await api.delete(`/admin/gallery/${g.id}`); notify.success('Photo removed.'); load(); reload() } catch (e) { notify.error(e) } }
  return (
    <div className="grid gap-6">
      <div className="card grid gap-4">
        <h2 className="text-2xl font-bold">Hero image</h2>
        <p className="text-sm text-white/60">The big photo at the top of the homepage. Use a landscape photo (at least 1600px wide, max 5 MB).</p>
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return
          const fd = new FormData(); fd.append('file', f); setBusy(true); setErr('')
          try { await api.post('/admin/hero', fd); notify.success('Hero image updated.'); reload(); onHero?.() } catch (e2) { setErr(errMsg(e2)); notify.error(e2) } finally { setBusy(false); e.target.value = '' }
        }} className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-pitch file:px-3 file:py-2 file:font-semibold file:text-coal" />
      </div>
      <div className="card grid gap-4">
        <h2 className="text-2xl font-bold">Gallery</h2>
        <p className="text-sm text-white/60">Stock photos (Unsplash) are marked. Upload Play Zone's own photos and remove the stock ones once approved.</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1"><label className="label">Caption (optional)</label><input className="input py-2" value={caption} onChange={(e) => setCaption(e.target.value)} /></div>
          <label className="btn-primary btn-sm cursor-pointer">{busy ? <Spinner className="h-4 w-4" /> : <Icon name="upload" className="h-4 w-4" />} Upload photo
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} /></label>
        </div>
        <Alert>{err}</Alert>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((g) => (
            <figure key={g.id} className="overflow-hidden rounded-xl border border-white/10">
              <img src={img(g.url)} alt={g.caption} className="aspect-[4/3] w-full object-cover" />
              <figcaption className="flex items-center justify-between gap-2 p-2 text-xs">
                <span className="truncate">{g.caption || '—'} {g.is_stock && <span className="sample">Stock</span>}</span>
                <button onClick={() => del(g)} className="text-white/50 hover:text-red-400" aria-label="Delete photo"><Icon name="trash" className="h-4 w-4" /></button>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function Content() {
  const [s, setS] = useState(null)
  const [tab, setTab] = useState(TABS[0])
  const load = () => api.get('/admin/settings').then((r) => setS(r.data))
  useEffect(() => { load() }, [])
  if (!s) return <div className="flex items-center gap-2 text-white/60"><Spinner /> Loading…</div>
  return (
    <>
      <AdminTitle title="Content & settings" sub="Changes go live immediately. Text changes also refresh the chatbot's knowledge index automatically." />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? 'bg-pitch text-coal' : 'bg-white/5 text-white/70 hover:text-white'}`}>{t}</button>)}
      </div>
      {tab === 'Homepage' && <SettingsForm group="content" initial={s.content} onSaved={load} fields={[
        { key: 'hero_title', label: 'Hero title', wide: true },
        { key: 'hero_subtitle', label: 'Hero subtitle', type: 'textarea', rows: 2 },
        { key: 'about', label: 'About Play Zone', type: 'textarea' },
        { key: 'footer_about', label: 'Footer about text', type: 'textarea', rows: 4 },
        { key: 'offers', label: 'What we offer', type: 'list', keys: ['title', 'text'] },
        { key: 'why', label: 'Why choose us', type: 'list', keys: ['title', 'text'] },
        { key: 'corporate_packages', label: 'Corporate packages', type: 'list', keys: ['name', 'text'] },
        { key: 'facilities', label: 'Facilities (used by the chatbot)', type: 'textarea' },
        { key: 'what_to_bring', label: 'What to bring (used by the chatbot)', type: 'textarea' },
      ]} />}
      {tab === 'Gallery' && <Gallery onHero={load} />}
      {tab === 'Policy' && <SettingsForm group="policy" initial={s.policy} onSaved={load} fields={[
        { key: 'advance', label: 'Advance payment', type: 'textarea' },
        { key: 'cancellation', label: 'Cancellation', type: 'textarea' },
        { key: 'refund', label: 'Refunds (be specific - customers care most about this)', type: 'textarea', rows: 4 },
        { key: 'rules', label: 'Arena rules', type: 'textarea' },
        { key: 'is_sample', label: 'Show "sample policy" notice (untick once Play Zone approves the wording)', type: 'checkbox', wide: true },
      ]} />}
      {tab === 'Contact details' && <SettingsForm group="business" initial={s.business} onSaved={load} fields={[
        { key: 'name', label: 'Business name' }, { key: 'tagline', label: 'Tagline' },
        { key: 'address', label: 'Address', wide: true },
        { key: 'phone', label: 'Phone (displayed)' }, { key: 'phone_tel', label: 'Phone for tel: links', help: 'International format, e.g. +923317776024' },
        { key: 'hours_text', label: 'Opening hours text', wide: true },
        { key: 'instagram', label: 'Instagram URL' }, { key: 'facebook', label: 'Facebook URL' },
        { key: 'google_rating', label: 'Google rating', type: 'number', step: '0.1' }, { key: 'google_reviews', label: 'Number of Google reviews', type: 'number' },
        { key: 'map_embed_url', label: 'Google Maps embed URL', wide: true }, { key: 'map_link', label: 'Google Maps directions link', wide: true },
      ]} />}
      {tab === 'Payment accounts' && <SettingsForm group="payment" initial={s.payment} onSaved={load} fields={[
        { key: 'instructions', label: 'Instructions shown to customers', type: 'textarea' },
        { key: 'jazzcash_title', label: 'JazzCash account title' }, { key: 'jazzcash_number', label: 'JazzCash number' },
        { key: 'easypaisa_title', label: 'EasyPaisa account title' }, { key: 'easypaisa_number', label: 'EasyPaisa number' },
      ]} />}
    </>
  )
}
