import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Banknote, Clock, PackageX, ShoppingBag, Plus, Check } from 'lucide-react'
import { ORDERS, ORGS, ORG_IDS, SALES, TOP_PRODUCTS, peso, pesoK, revenueSeries, stockStatus, type OrgId } from '../data'
import { Badge, Card, ChartTip, Empty, Kpi, OrgTag, PageHead, axis, btnGhost, btnPrimary, td, th } from './ui'
import { supabase } from '../supabase'

export type Metric = 'revenue' | 'sales'
export type Filter = { org: OrgId | 'all'; days: number; metric: Metric }

const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />

// Average ticket per transaction, still used by the (not yet connected) top-products card.
const TICKET: Record<OrgId, number> = { snap: 120, school: 140, sticker: 650, doc: 280 }
const toSales = (o: OrgId, v: number) => Math.round(v / TICKET[o])
const count = (v: number) => `${Math.round(v).toLocaleString()} sales`

const selectCls = 'h-9 rounded-lg bg-card shadow-card px-3 text-sm font-medium'

/* ---------- Supabase data ---------- */

type DbOrg = { id: string; name: string }
type DbOrder = { id: string; organization_id: string; total: number; status: string; created_at: string; ready_at: string | null }
type DbProduct = { id: string; organization_id: string; name: string; stock: number; reorder_level: number }
type DbTop = { name: string; organization_id: string; qty: number; revenue: number }

const DAY = 86400000
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const dayKey = (d: Date) => d.toLocaleDateString('en-CA')
const dayLabel = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const pct = (cur: number, prev: number) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : 0)

// Supabase returns at most 1000 rows per request, so we page through.
async function fetchOrders(sinceISO: string) {
  const rows: DbOrder[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('orders')
      .select('id,organization_id,total,status,created_at,ready_at')
      .gte('created_at', sinceISO)
      .order('created_at', { ascending: false })
      .range(from, from + 999)
    if (error) throw error
    rows.push(...((data ?? []) as DbOrder[]))
    if (!data || data.length < 1000) break
  }
  return rows
}

function useLive(days: number) {
  const [s, setS] = useState<{ loading: boolean; error: string | null; orgs: DbOrg[]; orders: DbOrder[]; products: DbProduct[]; top: DbTop[] }>({
    loading: true, error: null, orgs: [], orders: [], products: [], top: [],
  })
  useEffect(() => {
    let off = false
    setS((p) => ({ ...p, loading: true, error: null }))
    ;(async () => {
      try {
        const since = new Date(Date.now() - days * 2 * DAY).toISOString()
        const [orgs, orders, prods, top] = await Promise.all([
          supabase.from('organizations').select('id,name'),
          fetchOrders(since),
          supabase.from('products').select('id,organization_id,name,stock,reorder_level'),
          supabase.rpc('top_products', { p_days: days }),
        ])
        if (orgs.error) throw orgs.error
        if (prods.error) throw prods.error
        if (top.error) console.warn('top_products not available yet:', top.error.message)
        if (!off) setS({ loading: false, error: null, orgs: (orgs.data ?? []) as DbOrg[], orders, products: (prods.data ?? []) as DbProduct[], top: top.error ? [] : ((top.data ?? []) as DbTop[]) })
      } catch (e: any) {
        if (!off) setS((p) => ({ ...p, loading: false, error: e?.message ?? String(e) }))
      }
    })()
    return () => { off = true }
  }, [days])
  return s
}

/* ---------- Filters ---------- */

export function FilterBar({ f, setF }: { f: Filter; setF: (f: Filter) => void }) {
  const [custom, setCustom] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      <select value={f.org} onChange={(e) => setF({ ...f, org: e.target.value as Filter['org'] })} className={selectCls} aria-label="Organization">
        <option value="all">All organizations</option>
        {ORG_IDS.map((o) => <option key={o} value={o}>{ORGS[o].name}</option>)}
      </select>
      <select
        value={custom ? 'custom' : String(f.days)}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'custom') setCustom(true)
          else { setCustom(false); setF({ ...f, days: Number(v) }) }
        }}
        className={selectCls}
        aria-label="Date range"
      >
        <option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option>
        <option value="custom">Custom range</option>
      </select>
      <select value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value as Metric })} className={selectCls} aria-label="Metric">
        <option value="revenue">Revenue</option>
        <option value="sales">Sales</option>
      </select>
      {custom && (
        <div className="flex items-center gap-2 text-sm">
          <input type="date" defaultValue="2026-09-01" className="h-9 rounded-lg bg-card shadow-card px-2" />
          <span className="text-muted">to</span>
          <input type="date" defaultValue="2026-10-04" onChange={() => setF({ ...f, days: 34 })} className="h-9 rounded-lg bg-card shadow-card px-2" />
        </div>
      )}
    </div>
  )
}

/* ---------- Overview (live data) ---------- */

export function Overview({ f, setF }: { f: Filter; setF: (f: Filter) => void }) {
  const orgs = f.org === 'all' ? ORG_IDS : [f.org]
  const isRev = f.metric === 'revenue'
  const live = useLive(f.days)
  const [po, setPo] = useState<string[]>([])

  const m = useMemo(() => {
    // Match Supabase organizations to the app's org ids by name.
    const idMap = new Map<string, OrgId>()
    ORG_IDS.forEach((o) => {
      const want = [ORGS[o].name, ORGS[o].short].map(norm)
      live.orgs.forEach((r) => { if (want.includes(norm(r.name))) idMap.set(r.id, o) })
    })

    const now = Date.now()
    const start = now - f.days * DAY
    const prevStart = now - f.days * 2 * DAY
    const mine = live.orders.filter((r) => { const o = idMap.get(r.organization_id); return !!o && orgs.includes(o) })
    const cur = mine.filter((r) => +new Date(r.created_at) >= start)
    const prev = mine.filter((r) => { const t = +new Date(r.created_at); return t >= prevStart && t < start })

    const stat = (rows: DbOrder[]) => {
      let rev = 0, tSum = 0, tN = 0
      for (const r of rows) {
        rev += Number(r.total)
        if (r.ready_at) { tSum += (+new Date(r.ready_at) - +new Date(r.created_at)) / 60000; tN++ }
      }
      return { rev, n: rows.length, turn: tN ? tSum / tN : 0 }
    }

    // Daily series per organization
    const zero = () => Object.fromEntries(ORG_IDS.map((o) => [o, 0]))
    const revBuckets = new Map<string, any>()
    const cntBuckets = new Map<string, any>()
    for (let i = f.days - 1; i >= 0; i--) {
      const d = new Date(now - i * DAY)
      revBuckets.set(dayKey(d), { date: dayLabel(d), ...zero() })
      cntBuckets.set(dayKey(d), { date: dayLabel(d), ...zero() })
    }
    for (const r of cur) {
      const o = idMap.get(r.organization_id)!
      const k = dayKey(new Date(r.created_at))
      if (revBuckets.has(k)) { revBuckets.get(k)[o] += Number(r.total); cntBuckets.get(k)[o] += 1 }
    }

    const low = live.products
      .filter((p) => { const o = idMap.get(p.organization_id); return !!o && orgs.includes(o) && p.stock <= p.reorder_level })
      .map((p) => ({ sku: p.id, item: p.name, org: idMap.get(p.organization_id)!, qty: p.stock, reorder: p.reorder_level }))

    return {
      cur: stat(cur), prev: stat(prev),
      revSeries: [...revBuckets.values()], cntSeries: [...cntBuckets.values()],
      low, recent: cur.slice(0, 8).map((r) => ({ ...r, org: idMap.get(r.organization_id)! })),
      top: live.top.flatMap((t) => { const o = idMap.get(t.organization_id); return o && orgs.includes(o) ? [{ name: t.name, org: o, revenue: Number(t.revenue), qty: Number(t.qty) }] : [] }),
    }
  }, [live, f.days, f.org])

  const series = isRev ? m.revSeries : m.cntSeries
  const byOrg = orgs.map((o) => ({ name: ORGS[o].short, org: o, value: series.reduce((s: number, r: any) => s + (r[o] as number), 0) }))
  const fmt = isRev ? peso : count
  const short = isRev ? pesoK : (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))
  const label = isRev ? 'Revenue' : 'Sales'
  const low = m.low
  const products = m.top.map((p) => ({ ...p, value: isRev ? p.revenue : p.qty })).sort((a, b) => b.value - a.value).slice(0, 8)
  const avgNow = m.cur.rev / Math.max(m.cur.n, 1)
  const avgPrev = m.prev.rev / Math.max(m.prev.n, 1)

  return (
    <>
      <PageHead title="Good morning, Ramon" sub="All organizations" />
      <FilterBar f={f} setF={setF} />

      {live.loading && <p className="text-sm text-muted mb-3">Loading data from Supabase…</p>}
      {live.error && <p className="text-sm text-red-600 mb-3">Could not load data: {live.error}</p>}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        {isRev ? (
          <>
            <Kpi label="Total revenue" value={pesoK(m.cur.rev)} delta={pct(m.cur.rev, m.prev.rev)} hint={`vs prior ${f.days} days`} icon={<Banknote size={16} />} />
            <Kpi label="Total sales" value={m.cur.n.toLocaleString()} delta={pct(m.cur.n, m.prev.n)} hint="transactions" icon={<ShoppingBag size={16} />} />
          </>
        ) : (
          <>
            <Kpi label="Total sales" value={m.cur.n.toLocaleString()} delta={pct(m.cur.n, m.prev.n)} hint={`vs prior ${f.days} days`} icon={<ShoppingBag size={16} />} />
            <Kpi label="Avg sale value" value={peso(Math.round(avgNow))} delta={pct(avgNow, avgPrev)} hint="per transaction" icon={<Banknote size={16} />} />
          </>
        )}
        <Kpi label="Avg turnaround" value={`${Math.round(m.cur.turn)} min`} delta={pct(m.cur.turn, m.prev.turn)} goodWhenUp={false} hint="order → ready" icon={<Clock size={16} />} />
        <Kpi label="Low-stock items" value={String(low.length)} delta={0} goodWhenUp={false} hint="below reorder level" icon={<PackageX size={16} />} />
      </div>

      <div className="grid gap-4 grid-cols-1 xl:grid-cols-3 mb-4">
        <Card title={`${label} trend`} sub={`Daily ${label.toLowerCase()} · last ${f.days} days`} className="xl:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
              <LineChart data={series} margin={{ left: -8, right: 8 }}>
                {grid}
                <XAxis dataKey="date" tick={axis} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => (isRev ? `₱${v / 1000}k` : String(v))} />
                <Tooltip content={<ChartTip fmt={fmt} />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                {orgs.map((o) => <Line key={o} dataKey={o} name={ORGS[o].short} stroke={ORGS[o].color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={`${label} by organization`} sub="Period total">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
              <BarChart data={byOrg} margin={{ left: -8 }}>
                {grid}
                <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} interval={0} />
                <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => short(v)} />
                <Tooltip cursor={{ fill: 'var(--soft)' }} content={<ChartTip fmt={fmt} />} />
                <Bar dataKey="value" name={label} radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {byOrg.map((r) => <Cell key={r.org} fill={ORGS[r.org].color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-5 mb-4">
        <Card title="Top-selling products & services" sub={isRev ? 'By revenue' : 'By number of sales'} className="lg:col-span-3">
          {products.length ? (
            <div style={{ height: products.length * 34 + 20 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
                <BarChart data={products} layout="vertical" margin={{ left: 0, right: 16 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={170} tick={{ ...axis, fill: 'var(--fg)' }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'var(--soft)' }} content={<ChartTip fmt={fmt} />} />
                  <Bar dataKey="value" name={label} radius={[0, 6, 6, 0]} barSize={16}>
                    {products.map((p) => <Cell key={p.name} fill={ORGS[p.org].color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No product sales yet" body="Sales will appear here once orders are recorded for this organization." />}
        </Card>
        <Card title="Low-stock alerts" sub="At or below reorder level" className="lg:col-span-2">
          {low.length ? (
            <ul className="space-y-5">
              {low.map((i) => {
                const s = stockStatus(i as any)
                const done = po.includes(i.sku)
                return (
                  <li key={i.sku}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{i.item}</p>
                        <div className="mt-1 flex items-center gap-3 text-muted"><OrgTag org={i.org} /><Badge s={s} /></div>
                      </div>
                      <div className="text-right text-xs shrink-0">
                        <div className="tabular-nums font-semibold text-sm">{i.qty} <span className="text-muted font-normal">/ {i.reorder}</span></div>
                      </div>
                    </div>
                    <button disabled={done} onClick={() => setPo([...po, i.sku])} className={`mt-2.5 w-full justify-center ${done ? `${btnGhost} text-emerald-600` : btnPrimary} !py-1.5 !text-xs`}>
                      {done ? <><Check size={14} /> PO drafted</> : <><Plus size={14} /> Create purchase order</>}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <Empty title="All stocked up" body="No items are below their reorder level." />}
        </Card>
      </div>

      {/* NOTE: still sample data (the SALES estimates in ../data) */}
      <SalesTable orgs={orgs} />

      <Card title="Recent orders" action={<button className={btnGhost}>View all</button>}>
        <LiveOrdersTable rows={m.recent} />
      </Card>
    </>
  )
}

function LiveOrdersTable({ rows }: { rows: (DbOrder & { org: OrgId })[] }) {
  if (!rows.length) return <Empty title="No orders in this range" body="Try widening the date range or choosing another organization." />
  return (
    <div className="overflow-x-auto -mx-5">
      <table className="w-full text-sm">
        <thead><tr>{['Order ID', 'Organization', 'Status', 'Total', 'Date'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''} ${h === 'Total' ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="hover:bg-soft transition-colors">
              <td className={`${td} pl-5 tabular-nums font-medium`}>{o.id.slice(0, 8)}</td>
              <td className={td}><OrgTag org={o.org} /></td>
              <td className={`${td} capitalize`}>{o.status}</td>
              <td className={`${td} text-right tabular-nums font-medium`}>{peso(Number(o.total))}</td>
              <td className={`${td} text-muted text-xs pr-5`}>{new Date(o.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SalesTable({ orgs }: { orgs: OrgId[] }) {
  const rows = orgs.map((o) => SALES[o]).sort((a, b) => a.rank - b.rank)
  const sum = (k: 'low' | 'high' | 'mid' | 'perDay' | 'perYear') => rows.reduce((s, r) => s + r[k], 0)
  const num = `${td} text-right tabular-nums`
  return (
    <Card title="Sales estimates" sub="Monthly sales per business, ranked by midpoint" className="mb-4">
      <div className="overflow-x-auto -mx-5">
        <table className="w-full text-sm">
          <thead><tr>{['Rank', 'Business', 'Monthly low', 'Monthly high', 'Midpoint', 'Per day', 'Per year', 'Based on'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''} ${i >= 2 && i <= 6 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.org} className="hover:bg-soft">
                <td className={`${td} pl-5 tabular-nums text-muted`}>{r.rank}</td>
                <td className={td}><OrgTag org={r.org} /><div className="text-xs text-muted mt-0.5">{r.category}</div></td>
                <td className={num}>{peso(r.low)}</td>
                <td className={num}>{peso(r.high)}</td>
                <td className={`${num} font-semibold`}>{peso(r.mid)}</td>
                <td className={num}>{peso(r.perDay)}</td>
                <td className={num}>{peso(r.perYear)}</td>
                <td className={`${td} pr-5 text-xs text-muted whitespace-normal min-w-64`}>{r.basis}</td>
              </tr>
            ))}
            {rows.length > 1 && (
              <tr className="font-semibold">
                <td className={`${td} pl-5`} />
                <td className={td}>Total</td>
                <td className={num}>{peso(sum('low'))}</td>
                <td className={num}>{peso(sum('high'))}</td>
                <td className={num}>{peso(sum('mid'))}</td>
                <td className={num}>{peso(sum('perDay'))}</td>
                <td className={num}>{peso(sum('perYear'))}</td>
                <td className={`${td} pr-5`} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function OrdersTable({ rows }: { rows: typeof ORDERS }) {
  if (!rows.length) return <Empty title="No orders in this range" body="Try widening the date range or choosing another organization." />
  return (
    <div className="overflow-x-auto -mx-5">
      <table className="w-full text-sm">
        <thead><tr>{['Order ID', 'Organization', 'Customer', 'Status', 'Total', 'Date'].map((h, i) => <th key={h} className={`${th} ${i === 0 ? 'pl-5' : ''} ${h === 'Total' ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="hover:bg-soft transition-colors">
              <td className={`${td} pl-5 tabular-nums font-medium`}>{o.id}</td>
              <td className={td}><OrgTag org={o.org} /></td>
              <td className={td}>{o.customer}</td>
              <td className={td}><Badge s={o.status} /></td>
              <td className={`${td} text-right tabular-nums font-medium`}>{peso(o.total)}</td>
              <td className={`${td} text-muted text-xs pr-5`}>{o.date}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ---------- Organization pages (still sample data) ---------- */

type Viz = { title: string; sub: string; kind: 'bar' | 'hbar' | 'donut' | 'area' | 'stack'; data: any[]; keys?: { k: string; n: string; c: string }[]; fmt?: (v: number) => string }

const INK = 'var(--fg)'
const GRAY = '#A8A29E'

const OLD_REVENUE: Record<OrgId, number> = { snap: 219300, school: 312800, sticker: 258600, doc: 117600 }

function vizFor(org: OrgId): { kpis: [string, string, number, string][]; charts: Viz[] } {
  const c = ORGS[org].color
  const days = revenueSeries(14)
  switch (org) {
    case 'snap':
      return {
        kpis: [['Revenue', '₱219.3k', 9.8, 'last 30 days'], ['Prints', '41,820', 12.1, 'photos'], ['Delivery share', '38%', 4.2, 'via Lalamove'], ['Promo discount', '₱7.4k', -3.0, 'given away']],
        charts: [
          { title: 'Revenue by paper type', sub: 'Last 30 days', kind: 'hbar', fmt: peso, data: [{ name: 'Glossy 4R', v: 85000 }, { name: 'Matte 5R', v: 51300 }, { name: 'Luster A4', v: 38500 }, { name: 'Instax-style', v: 28700 }, { name: 'Canvas', v: 15800 }] },
          { title: 'Fulfillment split', sub: 'Pickup vs delivery', kind: 'donut', fmt: (v) => v + '%', data: [{ name: 'Store pickup', v: 62, c }, { name: 'Delivery', v: 38, c: INK }] },
          { title: 'Promo discount impact', sub: 'Gross vs net revenue by week', kind: 'stack', fmt: peso, keys: [{ k: 'net', n: 'Net revenue', c }, { k: 'disc', n: 'Discounts', c: GRAY }], data: ['W36', 'W37', 'W38', 'W39', 'W40'].map((w, i) => ({ name: w, net: 47200 + i * 2480, disc: [1300, 2000, 1100, 1800, 1200][i] })) },
        ],
      }
    case 'school':
      return {
        kpis: [['Revenue', '₱312.8k', 15.6, 'last 30 days'], ['Bundles sold', '412', 22.4, 'grade-level kits'], ['B2B share', '44%', 6.0, 'schools & offices'], ['Gross margin', '27.8%', -1.2, 'after COGS']],
        charts: [
          { title: 'Sales by category & brand', sub: 'Stacked by brand tier', kind: 'stack', fmt: peso, keys: [{ k: 'a', n: 'Mongol / Faber', c }, { k: 'b', n: 'Crayola / Pilot', c: INK }, { k: 'c', n: 'House brand', c: GRAY }], data: [{ name: 'Writing', a: 36800, b: 21600, c: 8400 }, { name: 'Paper', a: 28400, b: 12800, c: 19200 }, { name: 'Art', a: 11200, b: 26400, c: 4800 }, { name: 'Bags', a: 16400, b: 7200, c: 3600 }] },
          { title: 'Bundle sales by grade level', sub: 'Units', kind: 'bar', fmt: (v) => v + ' bundles', data: ['K', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'].map((g, i) => ({ name: g, v: [38, 64, 71, 58, 82, 55, 44][i] })) },
          { title: 'Purchases vs sales', sub: 'Monthly, ₱', kind: 'stack', fmt: peso, keys: [{ k: 'sales', n: 'Sales', c }, { k: 'purch', n: 'Purchases', c: GRAY }], data: ['May', 'Jun', 'Jul', 'Aug', 'Sep'].map((m, i) => ({ name: m, sales: [420, 910, 1240, 860, 640][i] * 400, purch: [610, 880, 520, 380, 410][i] * 400 })) },
        ],
      }
    case 'sticker':
      return {
        kpis: [['Revenue', '₱258.6k', 7.2, 'last 30 days'], ['Area printed', '18,940 sq ft', 10.5, 'tarp + vinyl'], ['Avg job time', '3h 12m', -8.4, 'pending → done'], ['Rush jobs', '61', 14.0, '+₱150 fee each']],
        charts: [
          { title: 'Sales by material & finish', sub: '₱, last 30 days', kind: 'stack', fmt: peso, keys: [{ k: 'gloss', n: 'Glossy', c }, { k: 'matte', n: 'Matte', c: INK }], data: [{ name: 'Tarp 10oz', gloss: 60800, matte: 24400 }, { name: 'Tarp 13oz', gloss: 39200, matte: 17600 }, { name: 'Vinyl', gloss: 34400, matte: 28800 }, { name: 'Clear sticker', gloss: 21600, matte: 7200 }, { name: 'Sintra board', gloss: 8800, matte: 15600 }] },
          { title: 'Total area printed', sub: 'Sq ft per day', kind: 'area', fmt: (v) => v + ' sq ft', data: days.map((d) => ({ name: d.date, v: Math.round((d.sticker as number) / 34) })) },
          { title: 'Production stage times', sub: 'Avg minutes in each stage', kind: 'bar', fmt: (v) => v + ' min', data: [{ name: 'Pending', v: 26 }, { name: 'Designing', v: 74 }, { name: 'Printing', v: 48 }, { name: 'Ready', v: 41 }, { name: 'Completed', v: 3 }] },
        ],
      }
    default:
      return {
        kpis: [['Revenue', '₱117.6k', 4.4, 'last 30 days'], ['Pages printed', '128,400', 6.8, 'A4 equivalent'], ['Binding / lamination', '732', 18.2, 'finishing jobs'], ['Staff on shift', '4', 0, 'today']],
        charts: [
          { title: 'Sales by print type', sub: 'Share of revenue', kind: 'donut', fmt: (v) => v + '%', data: [{ name: 'B&W', v: 46, c }, { name: 'Colored', v: 29, c: INK }, { name: 'Photocopy', v: 17, c: GRAY }, { name: 'Scan / rush', v: 8, c: 'var(--primary)' }] },
          { title: 'Pages printed', sub: 'Per day', kind: 'area', fmt: (v) => v.toLocaleString() + ' pp', data: days.map((d) => ({ name: d.date, v: Math.round((d.doc as number) / 2.3) })) },
          { title: 'Binding & lamination jobs', sub: 'Weekly count', kind: 'stack', fmt: (v) => v + ' jobs', keys: [{ k: 'bind', n: 'Binding', c }, { k: 'lam', n: 'Lamination', c: GRAY }], data: ['W36', 'W37', 'W38', 'W39', 'W40'].map((w, i) => ({ name: w, bind: [88, 96, 140, 121, 104][i], lam: [52, 61, 48, 70, 66][i] })) },
        ],
      }
  }
}

function VizChart({ v, color }: { v: Viz; color: string }) {
  const tip = <Tooltip cursor={{ fill: 'var(--soft)' }} content={<ChartTip fmt={v.fmt} />} />
  if (v.kind === 'donut')
    return (
      <div className="flex items-center gap-4 h-56">
        <div className="h-full w-1/2"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}><PieChart><Pie data={v.data} dataKey="v" nameKey="name" innerRadius="60%" outerRadius="95%" paddingAngle={2} stroke="none">{v.data.map((d) => <Cell key={d.name} fill={d.c} />)}</Pie>{tip}</PieChart></ResponsiveContainer></div>
        <ul className="flex-1 space-y-2 text-sm">{v.data.map((d) => <li key={d.name} className="flex justify-between gap-2"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: d.c }} />{d.name}</span><span className="tabular-nums text-muted">{d.v}%</span></li>)}</ul>
      </div>
    )
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
        {v.kind === 'area' ? (
          <AreaChart data={v.data} margin={{ left: -12, right: 8 }}>
            {grid}<XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} minTickGap={20} /><YAxis tick={axis} tickLine={false} axisLine={false} />{tip}
            <Area dataKey="v" name={v.title} stroke={color} strokeWidth={2} fill="none" />
          </AreaChart>
        ) : v.kind === 'hbar' ? (
          <BarChart data={v.data} layout="vertical" margin={{ right: 16 }}>
            <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={100} tick={{ ...axis, fill: 'var(--fg)' }} tickLine={false} axisLine={false} />{tip}
            <Bar dataKey="v" name={v.title} fill={color} radius={[0, 6, 6, 0]} barSize={16} />
          </BarChart>
        ) : (
          <BarChart data={v.data} margin={{ left: -4 }}>
            {grid}<XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} interval={0} /><YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(n) => (n >= 1000 ? `${n / 1000}k` : n)} />{tip}
            {v.kind === 'stack' && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />}
            {v.kind === 'stack'
              ? v.keys!.map((k, i) => <Bar key={k.k} dataKey={k.k} name={k.n} stackId={k.k === 'purch' || k.k === 'sales' ? undefined : 's'} fill={k.c} radius={i === v.keys!.length - 1 || k.k === 'sales' || k.k === 'purch' ? [5, 5, 0, 0] : 0} maxBarSize={36} />)
              : <Bar dataKey="v" name={v.title} fill={color} radius={[6, 6, 0, 0]} maxBarSize={40} />}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}

export function OrgPage({ org }: { org: OrgId }) {
  const o = ORGS[org]
  const base = vizFor(org)
  const sale = SALES[org]
  // Chart amounts were authored against an older revenue figure; rescale them to the monthly midpoint.
  const f = sale.mid / OLD_REVENUE[org]
  const charts = base.charts.map((v) => (v.fmt === peso ? { ...v, data: v.data.map((d) => Object.fromEntries(Object.entries(d).map(([k, x]) => [k, typeof x === 'number' ? Math.round(x * f) : x]))) } : v))
  const kpis: typeof base.kpis = [['Monthly sales', pesoK(sale.mid), base.kpis[0][2], `${pesoK(sale.low)}–${pesoK(sale.high)} range`], ['Per day', peso(sale.perDay), base.kpis[0][2], 'average'], ['Per year', pesoK(sale.perYear), base.kpis[0][2], 'projected'], ['Rank', `#${sale.rank} of 4`, 0, 'by monthly midpoint']]
  const orders = ORDERS.filter((r) => r.org === org)
  return (
    <>
      <PageHead title={o.name} />
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        {kpis.map(([l, v, d, h], i) => <Kpi key={l} label={l} value={v} delta={d} hint={h} goodWhenUp icon={<span className="size-2.5 rounded-full" style={{ background: o.color }} />} />)}
      </div>
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 mb-4">
        {charts.map((v, i) => <Card key={v.title} title={v.title} sub={v.sub} className={charts.length === 3 && i === 2 ? 'lg:col-span-2' : ''}><VizChart v={v} color={o.color} /></Card>)}
      </div>
      <Card title="Recent orders"><OrdersTable rows={orders} /></Card>
    </>
  )
}