import { useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Lock, Pencil, Plus, Search, UserPlus, X, Zap, Check } from 'lucide-react'
import { AUDIT, INVENTORY, JOBS, MATERIAL_USAGE, MOVEMENTS, ORGS, ORG_IDS, SUPPLIERS, USERS, stockStatus, type Job, type OrgId, type Status } from '../data'
import { Modal } from './Account'
import { Badge, Card, ChartTip, Empty, OrgTag, PageHead, axis, btnGhost, btnPrimary, td, th } from './ui'

const STAGES: Status[] = ['Pending', 'Designing', 'Printing', 'Ready', 'Completed']
const STAGE_DOT: Record<string, string> = { Pending: 'bg-slate-400', Designing: 'bg-sky-500', Printing: 'bg-neutral-900 dark:bg-neutral-200', Ready: 'bg-amber-500', Completed: 'bg-emerald-500' }

export function Queue() {
  const [jobs, setJobs] = useState<Job[]>(JOBS)
  const [org, setOrg] = useState<OrgId | 'all'>('all')
  const [drag, setDrag] = useState<string | null>(null)
  const move = (code: string, stage: Status) => setJobs((js) => js.map((j) => (j.code === code ? { ...j, stage, inStage: '0m' } : j)))
  const shown = jobs.filter((j) => org === 'all' || j.org === org)
  return (
    <>
      <PageHead title="Production Queue" sub="Drag a job to move it to another stage" />
      <div className="inline-flex flex-wrap rounded-lg bg-card shadow-card p-0.5 mb-5 text-sm">
        {(['all', ...ORG_IDS] as const).map((o) => (
          <button key={o} onClick={() => setOrg(o)} className={`h-8 px-3 rounded-md font-medium transition-colors ${org === o ? 'bg-primary text-white' : 'text-muted hover:text-fg'}`}>
            {o === 'all' ? 'All organizations' : ORGS[o].short}
          </button>
        ))}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-4 -mx-4 px-4 snap-x">
        {STAGES.map((s, si) => {
          const col = shown.filter((j) => j.stage === s)
          return (
            <div key={s} onDragOver={(e) => e.preventDefault()} onDrop={() => drag && move(drag, s)} className="snap-start shrink-0 w-[272px] rounded-lg bg-soft p-3">
              <div className="flex items-center justify-between px-1 mb-3">
                <span className="flex items-center gap-2 text-sm font-semibold"><span className={`size-2 rounded-full ${STAGE_DOT[s]}`} />{s}</span>
                <span className="text-sm tabular-nums text-muted">{col.length}</span>
              </div>
              <div className="space-y-2.5 min-h-24">
                {col.length === 0 && <p className="py-8 text-center text-xs text-muted">No jobs</p>}
                {col.map((j) => (
                  <article key={j.code} draggable onDragStart={() => setDrag(j.code)} onDragEnd={() => setDrag(null)} className="cursor-grab active:cursor-grabbing rounded-lg bg-card shadow-card p-3">
                    <div className="flex items-center justify-between">
                      <span className="tabular-nums text-xs font-semibold">{j.code}</span>
                      {j.rush && <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><Zap size={12} />Rush</span>}
                    </div>
                    <p className="text-sm font-medium mt-1.5">{j.title}</p>
                    <div className="mt-2"><OrgTag org={j.org} /></div>
                    <p className="mt-2 text-xs text-muted">{j.staff} · {j.inStage} in stage · due {j.due}</p>
                    {si < STAGES.length - 1 && (
                      <button onClick={() => move(j.code, STAGES[si + 1])} className="mt-2.5 flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                        Move to {STAGES[si + 1]} <ChevronRight size={12} />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

export function Inventory() {
  const [q, setQ] = useState('')
  const items = INVENTORY.filter((i) => i.item.toLowerCase().includes(q.toLowerCase()) || i.sku.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <PageHead title="Inventory & Suppliers" action={<button className={btnPrimary}><Plus size={15} /> New purchase order</button>} />
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-5 mb-4">
        <Card title="Stock items" sub={`${INVENTORY.length} SKUs tracked`} className="xl:col-span-3"
          action={<label className="flex items-center gap-2 h-8 rounded-lg bg-soft px-2.5 text-sm bg-card"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item or SKU" className="bg-transparent outline-none w-32 sm:w-40" /></label>}>
          {items.length ? (
            <div className="overflow-x-auto -mx-5">
              <table className="w-full text-sm">
                <thead><tr>{['Item', 'Org', 'Stock', 'Reorder', 'Status'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{items.map((i) => (
                  <tr key={i.sku} className="hover:bg-soft">
                    <td className={`${td} pl-5`}><div className="font-medium">{i.item}</div><div className="tabular-nums text-xs text-muted">{i.sku}</div></td>
                    <td className={td}><OrgTag org={i.org} /></td>
                    <td className={`${td} tabular-nums`}>{i.qty} <span className="text-muted text-xs">{i.unit}</span></td>
                    <td className={`${td} tabular-nums text-muted`}>{i.reorder}</td>
                    <td className={`${td} pr-5`}><Badge s={stockStatus(i)} /></td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <Empty title={`No items match “${q}”`} body="Check the spelling or search by SKU, e.g. PAP-4R-GL." />}
        </Card>
        <Card title="Material usage" sub="Monthly" className="xl:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
              <LineChart data={MATERIAL_USAGE} margin={{ left: -16, right: 8 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} /><YAxis tick={axis} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTip />} /><Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey="paper" name="Paper" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="ink" name="Ink" stroke="var(--fg)" strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="banner" name="Banner rolls" stroke={ORGS.sticker.color} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
        <Card title="Suppliers & purchase orders">
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-sm">
              <thead><tr>{['Supplier', 'PO', 'Delivery', 'Avg unit cost'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''} ${i === 3 ? 'text-right pr-5' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{SUPPLIERS.map((s) => (
                <tr key={s.po} className="hover:bg-soft">
                  <td className={`${td} pl-5`}><div className="font-medium">{s.name}</div><div className="text-xs text-muted">{s.items}</div></td>
                  <td className={`${td} tabular-nums text-xs text-primary`}>{s.po}</td>
                  <td className={td}><Badge s={s.status} /><div className="text-xs text-muted mt-0.5">ETA {s.eta}</div></td>
                  <td className={`${td} text-right tabular-nums pr-5`}>₱{s.cost.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Stock movements">
          <ul className="space-y-4">
            {MOVEMENTS.map((m, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className={`shrink-0 ${m.dir === 'in' ? 'text-emerald-600' : 'text-rose-600'}`}>{m.dir === 'in' ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
                <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{m.item}</p><p className="text-xs text-muted">{m.by} · {m.note}</p></div>
                <div className="text-right"><div className={`tabular-nums text-sm font-semibold ${m.dir === 'in' ? 'text-emerald-600' : 'text-rose-600'}`}>{m.dir === 'in' ? '+' : '−'}{m.qty}</div><div className="text-xs text-muted">{m.t}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}

export function Users() {
  const [users, setUsers] = useState(USERS)
  const [role, setRole] = useState('All')
  const [edit, setEdit] = useState<number | null>(null)
  const [tab, setTab] = useState<'people' | 'roles'>('people')
  const [invite, setInvite] = useState(false)
  const [members, setMembers] = useState<{ org: string; role: string }[]>([])
  const [uq, setUq] = useState('')
  const [uorg, setUorg] = useState('All')
  const [ust, setUst] = useState('All')
  const shown = users.map((u, i) => ({ ...u, i })).filter((u) => (role === 'All' || u.role === role) && (uorg === 'All' || u.org === uorg) && (ust === 'All' || u.status === ust) && (u.name + u.email).toLowerCase().includes(uq.toLowerCase()))
  const sel = 'h-9 rounded-lg bg-soft px-2 text-sm'
  const editing = edit !== null ? users[edit] : null
  return (
    <>
      <PageHead title="Users & Roles" action={<button onClick={() => { setMembers([]); setInvite(true) }} className={btnPrimary}><UserPlus size={15} /> Invite person</button>} />
      <div className="inline-flex rounded-lg bg-card shadow-card p-0.5 mb-4 text-sm">
        {([['people', 'People', users.length], ['roles', 'Roles & access', null]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-8 px-3 rounded-md font-medium ${tab === k ? 'bg-primary text-white' : 'text-muted hover:text-fg'}`}>
            {l}{n !== null && ` ${n}`}
          </button>
        ))}
      </div>
      {tab === 'roles' && <RolesAccess />}
      <div className={`grid gap-4 grid-cols-1 xl:grid-cols-3 ${tab === 'roles' ? 'hidden' : ''}`}>
        <Card title="People" sub={`${users.length} accounts`} className="xl:col-span-2"
          action={<div className="flex rounded-lg bg-soft p-0.5 text-xs">{['All', 'Super Admin', 'Staff', 'Customer'].map((r) => <button key={r} onClick={() => setRole(r)} className={`px-2.5 h-7 rounded-md font-semibold ${role === r ? 'bg-primary text-white' : 'text-muted'}`}>{r}</button>)}</div>}>
          <div className="flex flex-wrap gap-2 mb-4">
            <label className="flex-1 min-w-48 flex items-center gap-2 h-9 rounded-lg bg-soft px-2.5 text-sm"><Search size={14} className="text-muted" /><input value={uq} onChange={(e) => setUq(e.target.value)} placeholder="Search by name or email…" className="bg-transparent outline-none flex-1 min-w-0" /></label>
            <select value={uorg} onChange={(e) => setUorg(e.target.value)} className={sel}><option value="All">All organizations</option>{['All organizations', ...ORG_IDS.map((o) => ORGS[o].name)].map((o) => <option key={o} value={o}>{o === 'All organizations' ? 'Group-wide' : o}</option>)}</select>
            <select value={ust} onChange={(e) => setUst(e.target.value)} className={sel}><option value="All">All statuses</option><option>Active</option><option>Invited</option><option>Suspended</option></select>
          </div>
          {shown.length === 0 ? <Empty title="No people match these filters" body="Clear the search or pick a different organization or status." /> : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-sm">
              <thead><tr>{['Name', 'Organization', 'Role', 'Status', 'Last active', ''].map((h, i) => <th key={i} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{shown.map((u) => (
                <tr key={u.email} className="hover:bg-soft">
                  <td className={`${td} pl-5`}><div className="flex items-center gap-2.5"><span className="size-8 rounded-full bg-soft grid place-items-center text-xs font-bold">{u.name.split(' ').map((n) => n[0]).join('')}</span><div><div className="font-medium">{u.name}</div><div className="text-xs text-muted">{u.email}</div></div></div></td>
                  <td className={`${td} text-muted`}>{u.org}</td>
                  <td className={td}><span className={u.role === 'Super Admin' ? 'font-medium text-primary' : ''}>{u.role}</span></td>
                  <td className={td}><Badge s={u.status} /></td>
                  <td className={`${td} text-xs text-muted`}>{u.last}</td>
                  <td className={`${td} pr-5`}><button onClick={() => setEdit(u.i)} className={`${btnGhost} !px-2 !py-1 !text-xs`}><Pencil size={12} /> Manage</button></td>
                </tr>))}
              </tbody>
            </table>
          </div>
          )}
        </Card>
        <Card title="Audit log">
          <ol className="space-y-4">
            {AUDIT.map((a, i) => (
              <li key={i}>
                <p className="text-sm"><span className="font-semibold">{a.who}</span> <span className="text-muted">{a.action.toLowerCase()}</span></p>
                <p className="text-xs mt-0.5 break-words">{a.target}</p>
                <p className="text-xs text-muted mt-0.5">{a.t}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      {invite && (
        <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const m = members[0]; setUsers([...users, { name: String(f.get('name')), email: String(f.get('email')), org: m ? (members.length > 1 ? `${members.length} organizations` : m.org) : 'All organizations', role: String(f.get('role')) === 'none' ? (m?.role ?? 'Staff') : String(f.get('role')), status: 'Invited', last: '—' }]); setInvite(false); setTab('people') }}>
          <Modal title="Invite person" onClose={() => setInvite(false)} footer={<><button type="button" onClick={() => setInvite(false)} className={btnGhost}>Cancel</button><button type="submit" className={btnPrimary}><Check size={15} /> Send invitation</button></>}>
            <div className="grid sm:grid-cols-2 gap-3 mb-4">
              <label><span className="block text-xs font-semibold mb-1.5">Full name</span><input required name="name" placeholder="e.g. Elena Cruz" className="w-full h-10 rounded-lg bg-soft px-3 text-sm" /></label>
              <label><span className="block text-xs font-semibold mb-1.5">Email address</span><input required type="email" name="email" placeholder="name@printhub.ph" className="w-full h-10 rounded-lg bg-soft px-3 text-sm" /></label>
            </div>
            <label className="block text-xs font-semibold mb-1.5">Group role</label>
            <select name="role" className="w-full h-10 rounded-lg bg-soft px-3 text-sm mb-4"><option value="none">No group role (organization access only)</option><option>Super Admin</option></select>
            <p className="text-xs font-semibold mb-1.5">Organization memberships</p>
            {members.length === 0 ? <p className="text-xs text-muted mb-3">No organization memberships yet.</p> : (
              <ul className="mb-3 space-y-1.5">{members.map((m, i) => <li key={i} className="flex items-center justify-between text-sm rounded-lg bg-soft px-3 py-2"><span>{m.org} · <span className="text-muted">{m.role}</span></span><button type="button" onClick={() => setMembers(members.filter((_, j) => j !== i))} className="text-muted"><X size={14} /></button></li>)}</ul>
            )}
            <div className="flex gap-2">
              <select id="inv-org" className="flex-1 min-w-0 h-9 rounded-lg bg-soft px-2 text-sm">{ORG_IDS.map((o) => <option key={o}>{ORGS[o].name}</option>)}</select>
              <select id="inv-role" className="h-9 rounded-lg bg-soft px-2 text-sm"><option>Staff</option><option>Customer</option></select>
              <button type="button" onClick={() => { const o = (document.getElementById('inv-org') as HTMLSelectElement).value; const r = (document.getElementById('inv-role') as HTMLSelectElement).value; if (!members.some((m) => m.org === o)) setMembers([...members, { org: o, role: r }]) }} className={`${btnGhost} !py-1.5`}><Plus size={14} /> Add</button>
            </div>
          </Modal>
        </form>
      )}
      {editing && edit !== null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setEdit(null)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); setUsers(users.map((u, i) => (i === edit ? { ...u, role: String(fd.get('role')), status: String(fd.get('status')) } : u))); setEdit(null) }} className="w-full max-w-md bg-card rounded-lg shadow-card p-6">
            <div className="flex items-center justify-between mb-4"><h3 className="font-semibold">Edit {editing.name}</h3><button type="button" onClick={() => setEdit(null)} className="text-muted"><X size={18} /></button></div>
            <label className="block text-xs font-semibold text-muted mb-1">Role</label>
            <select name="role" defaultValue={editing.role} className="w-full h-10 rounded-lg bg-soft px-3 mb-3">{['Super Admin', 'Staff', 'Customer'].map((r) => <option key={r}>{r}</option>)}</select>
            <label className="block text-xs font-semibold text-muted mb-1">Status</label>
            <select name="status" defaultValue={editing.status} className="w-full h-10 rounded-lg bg-soft px-3 mb-5">{['Active', 'Invited', 'Suspended'].map((r) => <option key={r}>{r}</option>)}</select>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setEdit(null)} className={btnGhost}>Cancel</button><button className={btnPrimary}>Save changes</button></div>
          </form>
        </div>
      )}
    </>
  )
}

function RolesAccess() {
  const rows = [
    ['Overview & org analytics', 'View · Export', 'Own org only', 'No access'],
    ['Production Queue', 'View · Move · Assign', 'View · Move', 'Track own orders'],
    ['Inventory & Suppliers', 'View · Change · Create PO', 'View · Log movement', 'No access'],
    ['Users & Roles', 'View · Change · Remove', 'No access', 'No access'],
    ['Settings', 'View · Change', 'No access', 'No access'],
  ]
  const rules = [
    ['No self-demotion', "You can't change your own role or suspend your own account. Another Super Admin does it."],
    ['At least 2 active Super Admins', 'Demoting or suspending a Super Admin is blocked if fewer than 2 would remain.'],
    ['Super Admin does not inherit staff duties', 'Working inside an organization queue needs an explicit Staff membership there.'],
    ['Staff belong to one organization', 'Staff see data only for the organization they are assigned to.'],
  ]
  return (
    <div className="grid gap-4 grid-cols-1 xl:grid-cols-3">
      <Card title="Role permissions" className="xl:col-span-2">
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-sm">
            <thead><tr>{['Page', 'Super Admin', 'Staff', 'Customer'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>{rows.map(([p, ...r]) => (
              <tr key={p}><td className={`${td} pl-5 font-medium`}>{p}</td>{r.map((c, i) => <td key={i} className={`${td} text-xs ${c === 'No access' ? 'text-muted' : ''}`}>{c !== 'No access' && <Check size={12} className="inline mr-1 text-emerald-600" />}{c}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
      <Card title="Rules">
        <ul className="space-y-4">{rules.map(([t, d]) => (
          <li key={t} className="flex gap-3"><Lock size={14} className="text-muted mt-0.5 shrink-0" /><div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted mt-0.5">{d}</p></div></li>
        ))}</ul>
      </Card>
    </div>
  )
}

export function Settings() {
  const [t, setT] = useState({ mfa: true, digest: true, autopo: false, red: true, amber: true, overdue: true, roles: true, weekly: false })
  const Toggle = ({ k, label, d, ch }: { k: keyof typeof t; label: string; d: string; ch?: string }) => (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><p className="text-sm font-medium">{label}</p><p className="text-xs text-muted">{d}</p></div>
      {ch && <span className="ml-auto text-xs text-muted whitespace-nowrap">{ch}</span>}
      <button role="switch" aria-checked={t[k]} onClick={() => setT({ ...t, [k]: !t[k] })} className={`relative h-6 w-11 rounded-full transition-colors shrink-0 ${t[k] ? 'bg-primary' : 'bg-line'}`}><span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${t[k] ? 'left-[22px]' : 'left-0.5'}`} /></button>
    </div>
  )
  return (
    <>
      <PageHead title="System Settings" action={<button className={btnPrimary}>Save changes</button>} />
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
        <Card title="Organization" sub="Shown on receipts and invoices">
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            {[['Company name', 'PrintHub Solutions Inc.'], ['Country', 'Philippines (PHP ₱)'], ['TIN', '009-412-883-000'], ['Time zone', 'Asia/Manila (UTC+8)'], ['Support email', 'support@printhub.ph'], ['VAT rate', '12%']].map(([l, v]) => (
              <label key={l}><span className="block text-xs font-semibold text-muted mb-1">{l}</span><input defaultValue={v} className="w-full h-10 rounded-lg bg-soft px-3 outline-none focus:ring-2 focus:ring-primary" /></label>
            ))}
          </div>
        </Card>
        <Card title="Security & automation">
          <Toggle k="mfa" label="Require 2FA for staff" d="Staff must verify via authenticator app on sign-in." />
          <Toggle k="digest" label="Daily owner digest" d="Email a revenue summary to Super Admins every 7:00 AM." />
          <Toggle k="autopo" label="Auto-draft purchase orders" d="Create a draft PO when an item goes Critical." />
        </Card>
      </div>
      <Card title="Notifications" className="mt-4">
        <div className="grid xl:grid-cols-2 xl:gap-x-10">
          <div>
            <Toggle k="red" ch="In-app" label="Show critical alerts from every organization" d="Critical stock and overdue rush jobs appear in the bell." />
            <Toggle k="amber" ch="In-app" label="Show warnings from every organization" d="Low stock, delayed POs and pending invites also appear." />
          </div>
          <div>
            <Toggle k="overdue" ch="Email" label="Escalate overdue purchase orders" d="Email Super Admins when a PO is more than 3 days overdue." />
            <Toggle k="roles" ch="Email" label="Role and membership changes" d="Email Super Admins when anyone's role or organization changes." />
            <Toggle k="weekly" ch="Email" label="Weekly group digest" d="Monday 8:00 AM summary of revenue, margin and alerts across organizations." />
          </div>
        </div>
      </Card>
      <div className="mt-4"><Card><Empty title="No connected integrations" body="Connect Xendit, PayMongo, or Lalamove to sync payments and deliveries automatically." /></Card></div>
    </>
  )
}

