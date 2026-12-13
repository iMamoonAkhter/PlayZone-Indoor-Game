import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { img } from '../lib/api'
import { useSite } from '../lib/site'
import { Icon, PageHero } from '../components/ui'

export default function Gallery() {
  const { site } = useSite()
  const items = site?.gallery || []
  const [open, setOpen] = useState(null)
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <>
      <PageHero eyebrow="Gallery" title="Feel the game" image="/images/gallery-4.jpg">
        {items.some((g) => g.is_stock) ? <>Stock photos from Unsplash for now (<Link to="/credits" className="underline">credits</Link>) - Play Zone's own photos will go here.</> : 'Moments from Play Zone.'}
      </PageHero>
      <div className="container-pz columns-1 gap-4 py-10 sm:columns-2 lg:columns-3">
        {items.map((g) => (
          <button key={g.id} onClick={() => setOpen(g)} className="group relative mb-4 block w-full overflow-hidden rounded-2xl border border-white/10">
            <img src={img(g.url)} alt={g.caption || 'Play Zone'} loading="lazy" className="w-full transition duration-500 group-hover:scale-105" />
            {g.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 text-left text-sm font-medium">{g.caption}</span>}
          </button>
        ))}
      </div>
      {open && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/90 p-4" onClick={() => setOpen(null)} role="dialog" aria-label={open.caption}>
          <button className="absolute right-4 top-4 rounded-full bg-white/10 p-2" aria-label="Close"><Icon name="x" /></button>
          <img src={img(open.url)} alt={open.caption} className="max-h-[85vh] max-w-full rounded-xl" />
        </div>
      )}
    </>
  )
}
