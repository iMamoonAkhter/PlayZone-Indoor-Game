import { AdminTitle } from './AdminLayout'
import { CrudTable } from './forms'

export default function Staff() {
  return (
    <>
      <AdminTitle title="Staff accounts" sub="Staff can see the dashboard (without revenue), bookings, the slot calendar and enquiries. Owners can see everything." />
      <CrudTable title="Users" endpoint="/admin/users" canDelete={false}
        help="To remove someone's access, edit them and untick Active. Leave the password empty when editing to keep the current one."
        blank={{ email: '', name: '', password: '', role: 'staff', is_active: true }}
        columns={[{ label: 'Name', key: 'name' }, { label: 'Email', key: 'email' }, { label: 'Role', render: (r) => <span className="capitalize">{r.role}</span> }, { label: 'Active', render: (r) => (r.is_active ? 'Yes' : 'No') }]}
        fields={[
          { key: 'name', label: 'Name' },
          { key: 'email', label: 'Email', type: 'email', required: true },
          { key: 'password', label: 'Password (min 8 characters)', type: 'password', help: 'Required for new users' },
          { key: 'role', label: 'Role', type: 'select', options: [['staff', 'Staff'], ['owner', 'Owner']] },
          { key: 'is_active', label: 'Active', type: 'checkbox' },
        ]} />
    </>
  )
}
