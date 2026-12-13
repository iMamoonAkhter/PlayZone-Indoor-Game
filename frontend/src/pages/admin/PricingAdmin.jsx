import { useEffect, useState } from 'react'
import { api, fmtTime, pkr } from '../../lib/api'
import { AdminTitle } from './AdminLayout'
import { CrudTable, SettingsForm } from './forms'

const HOURS = Array.from({ length: 25 }, (_, h) => [h, h === 24 ? '12 AM (midnight)' : fmtTime(h * 60)])

export default function PricingAdmin() {
  const [settings, setSettings] = useState(null)
  const [sports, setSports] = useState([])
  const loadSports = () => api.get('/admin/sports').then((r) => setSports(r.data))
  useEffect(() => { api.get('/admin/settings').then((r) => setSettings(r.data)); loadSports() }, [])
  const sportOpts = [[null, 'All sports (default)'], ...sports.map((s) => [s.id, s.name])]
  return (
    <>
      <AdminTitle title="Pricing & sports" sub="Everything here is read live by the booking page and the chatbot." />
      <div className="grid gap-6">
        <CrudTable title="Time bands" endpoint="/admin/bands"
          help="Each slot is priced by the band its start time falls in. Day-specific bands (weekdays / weekends) override 'every day'. Values marked sample were seeded as placeholders."
          blank={{ name: '', sport_id: null, start_hour: 17, end_hour: 24, days: 'all', price_per_hour: 2500, is_peak: false }}
          columns={[
            { label: 'Name', render: (r) => <>{r.name} </> },
            { label: 'Hours', render: (r) => `${fmtTime(r.start_hour * 60)} - ${fmtTime(r.end_hour * 60)}` },
            { label: 'Days', key: 'days' },
            { label: 'Sport', render: (r) => sports.find((s) => s.id === r.sport_id)?.name || 'All' },
            { label: 'Per hour', render: (r) => <b className="text-pitch">{pkr(r.price_per_hour)}</b> },
            { label: 'Peak', render: (r) => (r.is_peak ? 'Yes' : '') },
          ]}
          fields={[
            { key: 'name', label: 'Name', required: true },
            { key: 'sport_id', label: 'Sport', type: 'select', numeric: true, options: sportOpts },
            { key: 'start_hour', label: 'Start hour', type: 'select', numeric: true, options: HOURS.slice(0, 24) },
            { key: 'end_hour', label: 'End hour', type: 'select', numeric: true, options: HOURS.slice(1), help: 'If end is before start, the band wraps past midnight.' },
            { key: 'days', label: 'Days', type: 'select', options: [['all', 'Every day'], ['weekdays', 'Weekdays (Mon-Fri)'], ['weekends', 'Weekends (Sat-Sun)']] },
            { key: 'price_per_hour', label: 'Price per hour (PKR)', type: 'number', min: 0, required: true },
            { key: 'is_peak', label: 'Peak band', type: 'checkbox' },
          ]} />

        {settings && (
          <SettingsForm group="booking" title="Slots, hours & booking rules" initial={settings.booking} fields={[
            { key: 'slot_minutes', label: 'Slot length', type: 'select', options: [[30, '30 minutes'], [45, '45 minutes'], [60, '60 minutes'], [90, '90 minutes'], [120, '120 minutes']] },
            { key: 'max_slots_per_booking', label: 'Max consecutive slots per online booking', type: 'number' },
            { key: 'open_hour', label: 'Bookable from', type: 'select', options: HOURS.slice(0, 24), help: '12 AM to 12 AM (midnight) = open 24 hours' },
            { key: 'close_hour', label: 'Bookable until', type: 'select', options: HOURS.slice(1) },
            { key: 'booking_window_days', label: 'How many days ahead can customers book', type: 'number' },
            { key: 'advance_percent', label: 'Advance payment (% of total)', type: 'number' },
            { key: 'allow_pay_at_venue', label: 'Allow "Pay at venue"', type: 'checkbox' },
            { key: 'allow_advance', label: 'Allow "Advance payment" (JazzCash / EasyPaisa)', type: 'checkbox' },
            { key: 'pricing_is_sample', label: 'Show "sample rates" notice (untick once prices are confirmed)', type: 'checkbox', wide: true },
            { key: 'rules_are_sample', label: 'Show "sample" on player limits (untick once confirmed)', type: 'checkbox', wide: true },
          ]} />
        )}

        <CrudTable title="Deals" endpoint="/admin/deals"
          blank={{ title: '', description: '', badge: '', is_active: true }}
          columns={[{ label: 'Title', render: (r) => <>{r.title} </> }, { label: 'Badge', key: 'badge' }, { label: 'Description', key: 'description' }, { label: 'Active', render: (r) => (r.is_active ? 'Yes' : 'No') }]}
          fields={[{ key: 'title', label: 'Title', required: true }, { key: 'badge', label: 'Badge (e.g. Students, Weekdays, Corporate)' }, { key: 'description', label: 'Description', type: 'textarea' }, { key: 'is_active', label: 'Active', type: 'checkbox' }]} />

        <CrudTable title="Sports" endpoint="/admin/sports" canDelete={false} onChange={loadSports}
          help="Cricket is the main sport. Add or activate other sports (e.g. football, badminton) once Play Zone confirms them - they then appear on the booking page and in the chatbot."
          blank={{ name: '', description: '', max_players_per_side: 8, is_active: true, sort_order: 10 }}
          columns={[{ label: 'Name', key: 'name' }, { label: 'Players / side', key: 'max_players_per_side' }, { label: 'Active', render: (r) => (r.is_active ? <span className="text-pitch">Bookable</span> : 'Hidden') }, { label: 'Description', key: 'description' }]}
          fields={[{ key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description', type: 'textarea' }, { key: 'max_players_per_side', label: 'Max players per side', type: 'number', min: 1, max: 30 }, { key: 'sort_order', label: 'Sort order', type: 'number' }, { key: 'is_active', label: 'Bookable online', type: 'checkbox' }]} />
      </div>
    </>
  )
}
