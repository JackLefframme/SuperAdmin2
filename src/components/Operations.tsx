import { useEffect, useState, type FormEvent } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownLeft, ArrowUpRight, Lock, Pencil, Plus, RefreshCw, Search, UserPlus, Check } from 'lucide-react'
import { MATERIAL_USAGE, MOVEMENTS, ORGS, ORG_IDS, peso, stockStatus, type OrgId } from '../data'
import { Modal } from './Account'
import { RefreshRow, useLive, type DbOrder } from './Analytics'
import { supabase, orgClients } from '../supabase'
import { Badge, Card, ChartTip, Empty, OrgTag, PageHead, axis, btnGhost, btnPrimary, td, th } from './ui'

const DAY = 86400000
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - +new Date(iso)) / 60000))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d`
}

/* ---------- Production Queue (live orders, stages differ per business) ---------- */

type Stage = { label: string; dot: string; re: RegExp }
const DOT = { grey: 'bg-slate-400', sky: 'bg-sky-500', ink: 'bg-neutral-900 dark:bg-neutral-200', amber: 'bg-amber-500', green: 'bg-emerald-500' }
const DONE = /complete|deliver|done|fulfil|closed/i
const FIRST = /pend|queue|placed|new/i

// Only the print shop designs and prints, so each business gets its own stages.
const STAGES: Record<OrgId, Stage[]> = {
  snap: [
    { label: 'Pending', dot: DOT.grey, re: FIRST },
    { label: 'Designing', dot: DOT.sky, re: /design/i },
    { label: 'Printing', dot: DOT.ink, re: /print|progress|production/i },
    { label: 'Ready', dot: DOT.amber, re: /ready|pick/i },
    { label: 'Completed', dot: DOT.green, re: DONE },
  ],
  school: [
    { label: 'Order placed', dot: DOT.grey, re: FIRST },
    { label: 'Preparing', dot: DOT.sky, re: /prepar|progress|brew|cook|making/i },
    { label: 'Ready', dot: DOT.amber, re: /ready|serve|pick/i },
    { label: 'Completed', dot: DOT.green, re: DONE },
  ],
  sticker: [
    { label: 'Pending', dot: DOT.grey, re: FIRST },
    { label: 'Packing', dot: DOT.sky, re: /pack|progress|process/i },
    { label: 'Ready', dot: DOT.amber, re: /ready|pick|ship/i },
    { label: 'Completed', dot: DOT.green, re: DONE },
  ],
  doc: [
    { label: 'Pending', dot: DOT.grey, re: FIRST },
    { label: 'Processing', dot: DOT.sky, re: /process|progress|pack/i },
    { label: 'Ready', dot: DOT.amber, re: /ready|pick|ship/i },
    { label: 'Completed', dot: DOT.green, re: DONE },
  ],
}
const SKIP = /cancel|refund|fail|reject/i
const QUEUE_DAYS = 14 // open orders from the last 14 days
const DONE_DAYS = 2 // finished orders stay on the board for 2 days

// Check the last stage first, so "completed" never lands in an earlier column.
const stageIndex = (org: OrgId, status: string) => {
  const st = STAGES[org]
  for (let i = st.length - 1; i > 0; i--) if (st[i].re.test(status)) return i
  return 0
}

function Board({ org, orders }: { org: OrgId; orders: DbOrder[] }) {
  const stages = STAGES[org]
  const last = stages.length - 1
  const now = Date.now()
  const mine = orders
    .filter((o) => o.org === org && !SKIP.test(o.status))
    .filter((o) => now - +new Date(o.created_at) < (stageIndex(org, o.status) === last ? DONE_DAYS : QUEUE_DAYS) * DAY)
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
  return (
    <div className="flex gap-4 overflow-x-auto pb-4 -mx-4 px-4 snap-x">
      {stages.map((s, si) => {
        const col = mine.filter((o) => stageIndex(org, o.status) === si)
        return (
          <div key={s.label} className="snap-start shrink-0 w-[272px] rounded-lg bg-soft p-3">
            <div className="flex items-center justify-between px-1 mb-3">
              <span className="flex items-center gap-2 text-sm font-semibold"><span className={`size-2 rounded-full ${s.dot}`} />{s.label}</span>
              <span className="text-sm tabular-nums text-muted">{col.length}</span>
            </div>
            <div className="space-y-2.5 min-h-24 max-h-[26rem] overflow-y-auto pr-1">
              {col.length === 0 && <p className="py-8 text-center text-xs text-muted">No orders</p>}
              {col.map((o) => (
                <article key={o.id} className="rounded-lg bg-card shadow-card p-3">
                  <span className="tabular-nums text-xs font-semibold break-all">{o.id}</span>
                  <p className="text-sm font-medium mt-1.5">{peso(Number(o.total))}</p>
                  <div className="mt-2"><OrgTag org={org} /></div>
                  <p className="mt-2 text-xs text-muted">Placed {ago(o.created_at)} ago · <span className="capitalize">{o.status.replace(/_/g, ' ')}</span></p>
                </article>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function Queue({ lockOrg }: { lockOrg?: OrgId }) {
  const live = useLive(QUEUE_DAYS, lockOrg ? [lockOrg] : undefined)
  const [org, setOrg] = useState<OrgId | 'all'>(lockOrg ?? 'all')
  const orgs = lockOrg ? [lockOrg] : org === 'all' ? ORG_IDS : [org]
  return (
    <>
      <PageHead title="Production Queue" sub="Live orders by stage. Each business has its own stages." />
      <RefreshRow live={live} />
      {live.warnings.map((w) => <p key={w} className="text-sm text-amber-600 mb-1">Could not reach {w}</p>)}
      {!lockOrg && (
        <div className="inline-flex flex-wrap rounded-lg bg-card shadow-card p-0.5 mb-5 text-sm">
          {(['all', ...ORG_IDS] as const).map((o) => (
            <button key={o} onClick={() => setOrg(o)} className={`h-8 px-3 rounded-md font-medium transition-colors ${org === o ? 'bg-primary text-white' : 'text-muted hover:text-fg'}`}>
              {o === 'all' ? 'All organizations' : ORGS[o].short}
            </button>
          ))}
        </div>
      )}
      {orgs.map((o) => (
        <section key={o} className="mb-6">
          {orgs.length > 1 && <div className="mb-3"><OrgTag org={o} /></div>}
          <Board org={o} orders={live.orders} />
        </section>
      ))}
      <p className="text-xs text-muted">Stages follow each business's order status. Moving orders between stages is done in each business's own system.</p>
    </>
  )
}

/* ---------- Inventory & Suppliers (live from each business's database) ---------- */

type StockRow = { key: string; org: OrgId; item: string; sku: string; qty: number; reorder: number; unit: string }
type SupplierRow = { key: string; org: OrgId; name: string; items: string }

async function readAll(client: typeof supabase, table: string, orgId: string | null) {
  const rows: any[] = []
  for (let from = 0; ; from += 1000) {
    let q = client.from(table).select('*')
    if (orgId) q = q.eq('organization_id', orgId)
    const { data, error } = await q.order('id').range(from, from + 999)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) return rows
  }
}

// A business with its own Supabase project is read from its printhub_* views,
// otherwise from the main database, filtered by its organization_id.
async function loadInventory(orgs: OrgId[]) {
  const stock: StockRow[] = [], suppliers: SupplierRow[] = [], problems: string[] = []
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
  await Promise.all(orgs.map(async (o) => {
    const remote = orgClients[o]
    const client = remote ?? supabase
    let orgId: string | null = null
    if (!remote) {
      const r = await supabase.from('organizations').select('id,name')
      if (r.error) { problems.push(`${ORGS[o].name}: ${r.error.message}`); return }
      const names = [ORGS[o].name, ...(o === 'snap' ? ['SnapPrintPH'] : [])].map(norm)
      const hit = (r.data ?? []).find((x: any) => names.includes(norm(x.name)))
      if (!hit) { problems.push(`${ORGS[o].name}: not found in the organizations table`); return }
      orgId = hit.id
    }
    const prefix = remote ? 'printhub_' : ''
    await Promise.all([
      readAll(client, prefix + 'products', orgId).then((rows) => {
        stock.push(...rows.map((p) => ({ key: `${o}:${p.id}`, org: o, item: String(p.name ?? 'Unnamed item'), sku: String(p.sku ?? p.id), qty: Number(p.stock ?? 0), reorder: Number(p.reorder_level ?? 0), unit: String(p.unit ?? '') })))
      }).catch((e) => { problems.push(`${ORGS[o].name} stock: ${e?.message ?? e}`) }),
      readAll(client, prefix + 'suppliers', orgId).then((rows) => {
        suppliers.push(...rows.map((x) => ({ key: `${o}:${x.id}`, org: o, name: String(x.name ?? 'Unnamed supplier'), items: String(x.items ?? '') })))
      }).catch((e) => { problems.push(`${ORGS[o].name} suppliers: ${e?.message ?? e}`) }),
    ])
  }))
  stock.sort((a, b) => ORG_IDS.indexOf(a.org) - ORG_IDS.indexOf(b.org) || a.item.localeCompare(b.item))
  suppliers.sort((a, b) => ORG_IDS.indexOf(a.org) - ORG_IDS.indexOf(b.org) || a.name.localeCompare(b.name))
  return { stock, suppliers, problems: problems.sort() }
}

export function Inventory({ lockOrg, readOnly }: { lockOrg?: OrgId; readOnly?: boolean }) {
  const [q, setQ] = useState('')
  const [data, setData] = useState<Awaited<ReturnType<typeof loadInventory>> | null>(null)
  const [busy, setBusy] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    let off = false
    setBusy(true)
    loadInventory(lockOrg ? [lockOrg] : ORG_IDS).then((d) => {
      if (off) return
      setData(d); setUpdatedAt(new Date()); setBusy(false)
    })
    return () => { off = true }
  }, [lockOrg, tick])

  const all = data?.stock ?? []
  const suppliers = data?.suppliers ?? []
  const items = all.filter((i) => i.item.toLowerCase().includes(q.toLowerCase()) || i.sku.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <PageHead title="Inventory & Suppliers" action={readOnly ? undefined : <button className={btnPrimary}><Plus size={15} /> New purchase order</button>} />
      <RefreshRow live={{ busy, updatedAt, refresh: () => setTick((t) => t + 1) }} />
      {data?.problems.map((p) => <p key={p} className="text-sm text-amber-600 mb-1">Could not load {p}</p>)}
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-5 mb-4 mt-3">
        <Card title="Stock items" sub={`${all.length} items tracked`} className="xl:col-span-3"
          action={<label className="flex items-center gap-2 h-8 rounded-lg bg-soft px-2.5 text-sm bg-card"><Search size={14} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item or SKU" className="bg-transparent outline-none w-32 sm:w-40" /></label>}>
          {!data ? <p className="text-sm text-muted py-6">Loading stock…</p> : items.length ? (
            <div className="overflow-auto -mx-5 max-h-[34rem]">
              <table className="w-full text-sm">
                <thead><tr>{['Item', 'Org', 'Stock', 'Reorder', 'Status'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{items.map((i) => (
                  <tr key={i.key} className="hover:bg-soft">
                    <td className={`${td} pl-5`}><div className="font-medium">{i.item}</div><div className="tabular-nums text-xs text-muted">{/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(i.sku) ? i.sku.slice(0, 8) : i.sku}</div></td>
                    <td className={td}><OrgTag org={i.org} /></td>
                    <td className={`${td} tabular-nums`}>{i.qty} <span className="text-muted text-xs">{i.unit}</span></td>
                    <td className={`${td} tabular-nums text-muted`}>{i.reorder}</td>
                    <td className={`${td} pr-5`}><Badge s={stockStatus(i)} /></td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : q ? <Empty title={`No items match “${q}”`} body="Check the spelling or search by SKU." /> : <Empty title="No stock items yet" body="Items appear here once a business shares its products." />}
        </Card>
        <Card title="Material usage" sub="Sample data, not connected yet" className="xl:col-span-2">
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
        <Card title="Suppliers" sub={`${suppliers.length} suppliers`}>
          {!data ? <p className="text-sm text-muted py-6">Loading suppliers…</p> : suppliers.length ? (
            <div className="overflow-auto -mx-5 max-h-[30rem]">
              <table className="w-full text-sm">
                <thead><tr>{['Supplier', 'Org', 'Supplies'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{suppliers.map((x) => (
                  <tr key={x.key} className="hover:bg-soft">
                    <td className={`${td} pl-5 font-medium`}>{x.name}</td>
                    <td className={td}><OrgTag org={x.org} /></td>
                    <td className={`${td} pr-5 text-muted !whitespace-normal`}>{x.items || '—'}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No suppliers shared yet" body="Suppliers appear here once a business shares its suppliers table." />}
        </Card>
        <Card title="Stock movements" sub="Sample data, not connected yet">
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

/* ---------- Users & Roles (real accounts from Supabase) ---------- */

type Role = 'super_admin' | 'org_admin' | 'viewer'
type Person = { id: string; name: string | null; email: string; role: Role; org: string | null; last_sign_in: string | null; created_at: string }
const ROLE_LABEL: Record<Role, string> = { super_admin: 'Super Admin', org_admin: 'Org Admin', viewer: 'Viewer' }
const ROLE_KEYS = Object.keys(ROLE_LABEL) as Role[]

const orgLabel = (n: string | null) => {
  if (!n) return 'All organizations'
  const k = ORG_IDS.find((o) => [ORGS[o].name, ...(o === 'snap' ? ['SnapPrintPH', 'Campus Print'] : [])].some((x) => x.toLowerCase() === n.toLowerCase()))
  return k ? ORGS[k].name : n
}
const initialsOf = (p: Person) => (p.name ?? p.email).split(/[ @.]/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase()

function PersonModal({ person, meEmail, onClose, onSaved }: { person: Person | null; meEmail?: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(person?.name ?? '')
  const [email, setEmail] = useState(person?.email ?? '')
  const [role, setRole] = useState<Role>(person?.role ?? 'org_admin')
  const [orgKey, setOrgKey] = useState<OrgId>(ORG_IDS.find((o) => orgLabel(person?.org ?? null) === ORGS[o].name) ?? ORG_IDS[0])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const self = !!person && !!meEmail && person.email.toLowerCase() === meEmail.toLowerCase()
  const input = 'w-full h-10 rounded-lg bg-soft px-3 text-sm'

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const { error } = await supabase.rpc('assign_role', { p_email: email.trim(), p_name: name.trim(), p_role: role, p_org: role === 'org_admin' ? ORGS[orgKey].name : null })
    setBusy(false)
    if (error) setErr(error.message)
    else onSaved()
  }
  const remove = async () => {
    if (!person || !window.confirm(`Remove access for ${person.name ?? person.email}? Their login stays, but they will see "No access yet".`)) return
    setBusy(true)
    const { error } = await supabase.from('profiles').delete().eq('id', person.id)
    setBusy(false)
    if (error) setErr(error.message)
    else onSaved()
  }

  return (
    <form onSubmit={save}>
      <Modal title={person ? `Edit ${person.name ?? person.email}` : 'Add person'} onClose={onClose}
        footer={<><button type="button" onClick={onClose} className={btnGhost}>Cancel</button><button type="submit" disabled={busy} className={btnPrimary}><Check size={15} /> {busy ? 'Saving…' : 'Save'}</button></>}>
        {!person && <p className="text-xs text-muted mb-4">Create the login first in Supabase under Authentication → Users → Add user (tick Auto Confirm). Then enter the same email here to give it a role.</p>}
        <div className="grid sm:grid-cols-2 gap-3 mb-4">
          <label><span className="block text-xs font-semibold mb-1.5">Full name</span><input required value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
          <label><span className="block text-xs font-semibold mb-1.5">Email</span><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} readOnly={!!person} className={`${input} ${person ? 'opacity-60' : ''}`} /></label>
        </div>
        <label className="block text-xs font-semibold mb-1.5">Role</label>
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self} className={`${input} mb-4`}>{ROLE_KEYS.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
        {role === 'org_admin' && (
          <>
            <label className="block text-xs font-semibold mb-1.5">Organization</label>
            <select value={orgKey} onChange={(e) => setOrgKey(e.target.value as OrgId)} disabled={self} className={`${input} mb-4`}>{ORG_IDS.map((o) => <option key={o} value={o}>{ORGS[o].name}</option>)}</select>
          </>
        )}
        {self && <p className="text-xs text-muted mb-3">You can't change your own role. Another Super Admin can do it.</p>}
        {err && <p className="text-sm text-primary mb-3">{err}</p>}
        {person && !self && <button type="button" onClick={remove} disabled={busy} className="text-xs font-semibold text-rose-600 hover:underline">Remove access</button>}
      </Modal>
    </form>
  )
}

export function Users({ meEmail }: { meEmail?: string }) {
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'people' | 'roles'>('people')
  const [role, setRole] = useState('All')
  const [uq, setUq] = useState('')
  const [uorg, setUorg] = useState('All')
  const [ust, setUst] = useState('All')
  const [modal, setModal] = useState<{ person: Person | null } | null>(null)

  const load = async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('list_people')
    if (error) setError(error.message)
    else { setPeople((data ?? []) as Person[]); setError(null) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const status = (p: Person) => (p.last_sign_in ? 'Active' : 'Invited')
  const shown = people.filter((p) =>
    (role === 'All' || ROLE_LABEL[p.role] === role) &&
    (uorg === 'All' || orgLabel(p.org) === uorg) &&
    (ust === 'All' || status(p) === ust) &&
    ((p.name ?? '') + p.email).toLowerCase().includes(uq.toLowerCase()))
  const recent = [...people].filter((p) => p.last_sign_in).sort((a, b) => +new Date(b.last_sign_in!) - +new Date(a.last_sign_in!)).slice(0, 6)
  const sel = 'h-9 rounded-lg bg-soft px-2 text-sm'

  return (
    <>
      <PageHead title="Users & Roles" action={
        <div className="flex items-center gap-2">
          <button onClick={load} disabled={loading} className={`${btnGhost} inline-flex items-center gap-1.5`}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh</button>
          <button onClick={() => setModal({ person: null })} className={btnPrimary}><UserPlus size={15} /> Add person</button>
        </div>} />
      <div className="inline-flex rounded-lg bg-card shadow-card p-0.5 mb-4 text-sm">
        {([['people', 'People', people.length], ['roles', 'Roles & access', null]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-8 px-3 rounded-md font-medium ${tab === k ? 'bg-primary text-white' : 'text-muted hover:text-fg'}`}>{l}{n !== null && ` ${n}`}</button>
        ))}
      </div>
      {error && <p className="text-sm text-primary mb-3">Could not load people: {error}. If the page says the function does not exist, run the Users & Roles SQL in Supabase.</p>}
      {tab === 'roles' && <RolesAccess />}
      <div className={`grid gap-4 grid-cols-1 xl:grid-cols-3 ${tab === 'roles' ? 'hidden' : ''}`}>
        <Card title="People" sub={`${people.length} accounts`} className="xl:col-span-2"
          action={<div className="flex rounded-lg bg-soft p-0.5 text-xs">{['All', ...ROLE_KEYS.map((r) => ROLE_LABEL[r])].map((r) => <button key={r} onClick={() => setRole(r)} className={`px-2.5 h-7 rounded-md font-semibold ${role === r ? 'bg-primary text-white' : 'text-muted'}`}>{r}</button>)}</div>}>
          <div className="flex flex-wrap gap-2 mb-4">
            <label className="flex-1 min-w-48 flex items-center gap-2 h-9 rounded-lg bg-soft px-2.5 text-sm"><Search size={14} className="text-muted" /><input value={uq} onChange={(e) => setUq(e.target.value)} placeholder="Search by name or email…" className="bg-transparent outline-none flex-1 min-w-0" /></label>
            <select value={uorg} onChange={(e) => setUorg(e.target.value)} className={sel}><option value="All">All organizations</option><option value="All organizations">Group-wide</option>{ORG_IDS.map((o) => <option key={o} value={ORGS[o].name}>{ORGS[o].name}</option>)}</select>
            <select value={ust} onChange={(e) => setUst(e.target.value)} className={sel}><option value="All">All statuses</option><option value="Active">Active</option><option value="Invited">Not signed in yet</option></select>
          </div>
          {loading && !people.length ? <p className="text-sm text-muted py-6">Loading accounts…</p> : shown.length === 0 ? <Empty title="No people match these filters" body="Clear the search, or add a person with the button above." /> : (
            <div className="overflow-x-auto -mx-5">
              <table className="w-full text-sm">
                <thead><tr>{['Name', 'Organization', 'Role', 'Status', 'Last active', ''].map((h, i) => <th key={i} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{shown.map((p) => (
                  <tr key={p.id} className="hover:bg-soft">
                    <td className={`${td} pl-5`}><div className="flex items-center gap-2.5"><span className="size-8 rounded-full bg-soft grid place-items-center text-xs font-bold">{initialsOf(p)}</span><div><div className="font-medium">{p.name ?? p.email}</div><div className="text-xs text-muted">{p.email}</div></div></div></td>
                    <td className={`${td} text-muted`}>{orgLabel(p.org)}</td>
                    <td className={td}><span className={p.role === 'super_admin' ? 'font-medium text-primary' : ''}>{ROLE_LABEL[p.role]}</span></td>
                    <td className={td}><Badge s={status(p)} /></td>
                    <td className={`${td} text-xs text-muted`}>{p.last_sign_in ? `${ago(p.last_sign_in)} ago` : '—'}</td>
                    <td className={`${td} pr-5`}><button onClick={() => setModal({ person: p })} className={`${btnGhost} !px-2 !py-1 !text-xs`}><Pencil size={12} /> Manage</button></td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Recent sign-ins">
          {recent.length === 0 ? <p className="text-sm text-muted">No sign-ins yet.</p> : (
            <ol className="space-y-4">
              {recent.map((p) => (
                <li key={p.id}>
                  <p className="text-sm"><span className="font-semibold">{p.name ?? p.email}</span> <span className="text-muted">signed in</span></p>
                  <p className="text-xs mt-0.5">{ROLE_LABEL[p.role]} · {orgLabel(p.org)}</p>
                  <p className="text-xs text-muted mt-0.5">{new Date(p.last_sign_in!).toLocaleString()}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      {modal && <PersonModal person={modal.person} meEmail={meEmail} onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />}
    </>
  )
}

function RolesAccess() {
  const rows = [
    ['Overview & organization pages', 'All organizations', 'Own organization only', 'All organizations · read-only'],
    ['Production Queue', 'All organizations', 'Own organization only', 'All organizations · view only'],
    ['Inventory & Suppliers', 'All organizations · create PO', 'Own organization only', 'All organizations · view only'],
    ['Users & Roles', 'Add · change · remove', 'No access', 'No access'],
    ['Settings', 'View · Change', 'No access', 'No access'],
  ]
  const rules = [
    ['No self-demotion', "You can't change your own role or remove your own access. Another Super Admin does it."],
    ['Accounts are created by a Super Admin', 'There is no public sign-up. A Super Admin creates each login in Supabase, then gives it a role here.'],
    ['Org Admins see one business', 'They only see the organization they are assigned to.'],
    ['Viewers can look, not change', 'They see every organization but have no editing buttons.'],
  ]
  return (
    <div className="grid gap-4 grid-cols-1 xl:grid-cols-3">
      <Card title="Role permissions" className="xl:col-span-2">
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-sm">
            <thead><tr>{['Page', 'Super Admin', 'Org Admin', 'Viewer'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''}`}>{h}</th>)}</tr></thead>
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

