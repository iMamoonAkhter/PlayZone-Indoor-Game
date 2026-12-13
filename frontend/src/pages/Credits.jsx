import { CREDITS } from '../lib/credits'
import { PageHero } from '../components/ui'

export default function Credits() {
  return (
    <>
      <PageHero eyebrow="Credits" title="Photo credits">Stock photos used on this site are free photos from Unsplash, used under the Unsplash License. They will be replaced with Play Zone's own photos.</PageHero>
      <div className="container-pz grid gap-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {CREDITS.map((c) => (
          <figure key={c.file} className="card p-3">
            <img src={`/images/${c.file}`} alt={c.what} className="aspect-[4/3] w-full rounded-xl object-cover" loading="lazy" />
            <figcaption className="mt-3 text-sm">
              <p className="text-white/80">{c.what}</p>
              <p className="text-white/50">Photo by <a className="text-pitch underline" href={`${c.profile}?utm_source=playzone&utm_medium=referral`} target="_blank" rel="noreferrer">{c.name}</a> on <a className="underline" href={`${c.photo}?utm_source=playzone&utm_medium=referral`} target="_blank" rel="noreferrer">Unsplash</a></p>
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  )
}
