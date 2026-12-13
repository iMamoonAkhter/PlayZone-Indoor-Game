import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="container-pz grid min-h-[60vh] place-items-center text-center">
      <div>
        <p className="font-display text-8xl font-extrabold text-pitch">404</p>
        <h1 className="mt-2 text-4xl font-extrabold">Out of the ground!</h1>
        <p className="mt-2 text-white/60">That page doesn't exist.</p>
        <div className="mt-6 flex justify-center gap-3"><Link to="/" className="btn-ghost">Home</Link><Link to="/book" className="btn-primary">Book a Slot</Link></div>
      </div>
    </div>
  )
}
