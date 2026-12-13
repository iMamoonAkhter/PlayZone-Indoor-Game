import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import 'react-toastify/dist/ReactToastify.css'
import './index.css'
import { Bounce, ToastContainer } from 'react-toastify'
import { SiteProvider } from './lib/site'
import { AuthProvider, RequireAuth } from './lib/auth'
import PublicLayout from './components/PublicLayout'
import Home from './pages/Home'
import Book from './pages/Book'
import MyBooking from './pages/MyBooking'
import Pricing from './pages/Pricing'
import Corporate from './pages/Corporate'
import Gallery from './pages/Gallery'
import Policy from './pages/Policy'
import Contact from './pages/Contact'
import Credits from './pages/Credits'
import NotFound from './pages/NotFound'

const AdminLogin = lazy(() => import('./pages/admin/Login'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const Bookings = lazy(() => import('./pages/admin/Bookings'))
const Calendar = lazy(() => import('./pages/admin/Calendar'))
const PricingAdmin = lazy(() => import('./pages/admin/PricingAdmin'))
const Content = lazy(() => import('./pages/admin/Content'))
const Knowledge = lazy(() => import('./pages/admin/Knowledge'))
const ChatLogs = lazy(() => import('./pages/admin/ChatLogs'))
const Enquiries = lazy(() => import('./pages/admin/Enquiries'))
const Staff = lazy(() => import('./pages/admin/Staff'))

const Loading = () => <div className="grid min-h-[50vh] place-items-center text-white/50">Loading…</div>

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SiteProvider>
        <AuthProvider>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route index element={<Home />} />
                <Route path="book" element={<Book />} />
                <Route path="my-booking" element={<MyBooking />} />
                <Route path="pricing" element={<Pricing />} />
                <Route path="corporate" element={<Corporate />} />
                <Route path="gallery" element={<Gallery />} />
                <Route path="policy" element={<Policy />} />
                <Route path="contact" element={<Contact />} />
                <Route path="credits" element={<Credits />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="admin/login" element={<AdminLogin />} />
              <Route path="admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
                <Route index element={<Dashboard />} />
                <Route path="bookings" element={<Bookings />} />
                <Route path="calendar" element={<Calendar />} />
                <Route path="enquiries" element={<Enquiries />} />
                <Route path="pricing" element={<RequireAuth owner><PricingAdmin /></RequireAuth>} />
                <Route path="content" element={<RequireAuth owner><Content /></RequireAuth>} />
                <Route path="knowledge" element={<RequireAuth owner><Knowledge /></RequireAuth>} />
                <Route path="chat-logs" element={<RequireAuth owner><ChatLogs /></RequireAuth>} />
                <Route path="staff" element={<RequireAuth owner><Staff /></RequireAuth>} />
              </Route>
            </Routes>
          </Suspense>
        </AuthProvider>
      </SiteProvider>
      <ToastContainer position="top-right" autoClose={4000} theme="dark" transition={Bounce} newestOnTop pauseOnFocusLoss={false} limit={4} />
    </BrowserRouter>
  </React.StrictMode>,
)
