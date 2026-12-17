import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Banknote, Clock, PackageX, ShoppingBag, Plus, Check, RefreshCw } from 'lucide-react'
import { ORDERS, ORGS, ORG_IDS, SALES, TOP_PRODUCTS, peso, pesoK, revenueSeries, stockStatus, type OrgId } from '../data'
import { Badge, Card, ChartTip, Empty, Kpi, OrgTag, PageHead, axis, btnGhost, btnPrimary, td, th } from './ui'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase, orgClients } from '../supabase'

export type Metric = 'revenue' | 'sales'
export type Filter = { org: OrgId | 'all'; days: number; metric: Metric; from?: string; to?: string }

const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />

// Average ticket per transaction, still used by the (not yet connected) top-products card.
const TICKET: Record<OrgId, number> = { snap: 120, school: 140, sticker: 650, doc: 280 }
const toSales = (o: OrgId, v: number) => Math.round(v / TICKET[o])
const count = (v: number) => `${Math.round(v).toLocaleString()} sales`

const selectCls = 'h-9 rounded-lg bg-card shadow-card px-3 text-sm font-medium'

/* ---------- Supabase data ---------- */

type DbOrg = { id: string; name: string }
export type DbOrder = { id: string; total: number; status: string; created_at: string; ready_at: string | null; org?: OrgId }
type DbProduct = { id: string; name: string; stock: number; reorder_level: number; org?: OrgId }
type DbInfo = { org: OrgId; source: string; count: number; newest: string | null }
type DbTop = { name: string; organization_id?: string; qty: number; revenue: number; org?: OrgId }

const DAY = 86400000
// Which Supabase project each business is read from (from .env), shown in the "Data sources" note
const envUrls: Record<OrgId, string | undefined> = {
  snap: import.meta.env.VITE_SNAP_URL,
  school: import.meta.env.VITE_SCHOOL_URL,
  sticker: import.meta.env.VITE_STICKER_URL,
  doc: import.meta.env.VITE_DOC_URL,
}
const projectOf = (u?: string) => { try { return new URL(u!).host.replace('.supabase.co', '') } catch { return 'not set' } }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const dayKey = (d: Date) => d.toLocaleDateString('en-CA')
const dayLabel = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const pct = (cur: number, prev: number) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : 0)

// Supabase returns at most 1000 rows per request, so we page through, 5 pages at a time.
export const ORDER_CAP = 500000 // Analytics page: safety limit per business
const LIVE_CAP = 30000 // pages that refresh every 30 s stay lighter
async function fetchOrders(client: SupabaseClient, sinceISO: string, orgId: string | null, toISO?: string, cap = LIVE_CAP) {
  const page = async (from: number) => {
    let q = client.from(orgId ? 'orders' : 'printhub_orders').select('id,total,status,created_at,ready_at').gte('created_at', sinceISO)
    if (toISO) q = q.lt('created_at', toISO)
    if (orgId) q = q.eq('organization_id', orgId)
    // id breaks ties, so orders with the same timestamp are not skipped or repeated between pages
    const { data, error } = await q.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 999)
    if (error) throw error
    return (data ?? []) as unknown as DbOrder[]
  }
  const rows = await page(0)
  let done = rows.length < 1000
  while (!done && rows.length < cap) {
    const start = rows.length
    const n = Math.min(5, Math.ceil((cap - start) / 1000))
    const pages = await Promise.all(Array.from({ length: n }, (_, i) => page(start + i * 1000)))
    for (const p of pages) {
      rows.push(...p)
      if (p.length < 1000) { done = true; break }
    }
  }
  return rows
}

// Orders of one business between two moments, from its own project or from the main database.
export async function fetchOrgOrders(o: OrgId, fromISO: string, toISO: string): Promise<DbOrder[]> {
  const remote = orgClients[o]
  let orgId: string | null = null
  if (!remote) {
    const r = await supabase.from('organizations').select('id,name')
    if (r.error) throw r.error
    const hit = ((r.data ?? []) as DbOrg[]).find((x) => [ORGS[o].name, ORGS[o].short, ...(o === 'snap' ? ['SnapPrintPH', 'Campus Print'] : [])].map(norm).includes(norm(x.name)))
    if (!hit) return []
    orgId = hit.id
  }
  return (await fetchOrders(remote ?? supabase, fromISO, orgId, toISO, ORDER_CAP)).map((r) => ({ ...r, org: o }))
}

// Loads one organization: from its own Supabase project if it is set in .env, otherwise from your main database.
async function loadOrg(o: OrgId, days: number, sinceISO: string, toISO?: string, skipTop?: boolean) {
  const remote = orgClients[o]
  const client = remote ?? supabase
  let orgId: string | null = null
  if (!remote) {
    const r = await supabase.from('organizations').select('id,name')
    if (r.error) throw r.error
    const hit = ((r.data ?? []) as DbOrg[]).find((x) => [ORGS[o].name, ORGS[o].short, ...(o === 'snap' ? ['SnapPrintPH', 'Campus Print'] : [])].map(norm).includes(norm(x.name)))
    if (!hit) return { orders: [] as DbOrder[], products: [] as DbProduct[], top: [] as DbTop[], info: { org: o, source: 'main database', count: 0, newest: null } as DbInfo }
    orgId = hit.id
  }
  let orders: DbOrder[] = []
  try {
    orders = (await fetchOrders(client, sinceISO, orgId, toISO)).map((r) => ({ ...r, org: o }))
  } catch (e: any) {
    if (!remote) throw e // your own database must work; a teammate project may only share products for now
    console.warn(`${ORGS[o].name}: orders not shared yet (${e?.message ?? e})`)
  }
  let pq = client.from(orgId ? 'products' : 'printhub_products').select('id,name,stock,reorder_level')
  if (orgId) pq = pq.eq('organization_id', orgId)
  const prods = await pq
  if (prods.error && !remote) throw prods.error
  if (prods.error) console.warn(`${ORGS[o].name}: products not shared yet (${prods.error.message})`)
  const top: { data: any; error: any } = skipTop ? { data: [], error: null } : await client.rpc(orgId ? 'top_products' : 'printhub_top_products', { p_days: days })
  if (top.error) console.warn(`top_products not available for ${ORGS[o].name}:`, top.error.message)
  const topRows = top.error ? [] : ((top.data ?? []) as DbTop[]).filter((t) => !orgId || t.organization_id === orgId)
  return {
    orders,
    products: ((prods.data ?? []) as unknown as DbProduct[]).map((p) => ({ ...p, org: o })),
    top: topRows.map((t) => ({ ...t, org: o })),
    info: { org: o, source: remote ? projectOf(envUrls[o]) : 'main database', count: orders.length, newest: orders[0]?.created_at ?? null } as DbInfo,
  }
}

export function useLive(days: number, only?: OrgId[], range?: { from: number; to: number }) {
  const [s, setS] = useState<{ loading: boolean; error: string | null; warnings: string[]; orders: DbOrder[]; products: DbProduct[]; top: DbTop[]; sources: DbInfo[]; updatedAt: Date | null }>({
    loading: true, error: null, warnings: [], orders: [], products: [], top: [], sources: [], updatedAt: null,
  })
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)

  // Re-fetch every 30 seconds, and again whenever the browser tab becomes visible
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000)
    const onVisible = () => { if (document.visibilityState === 'visible') setTick((t) => t + 1) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [])

  useEffect(() => {
    let off = false
    setS((p) => ({ ...p, error: null }))
    setBusy(true)
    ;(async () => {
      const since = range ? new Date(range.from - (range.to - range.from)).toISOString() : new Date(Date.now() - days * 2 * DAY).toISOString()
      const until = range ? new Date(range.to).toISOString() : undefined
      const warnings: string[] = []
      const parts = await Promise.all((only ?? ORG_IDS).map(async (o) => {
        try { return await loadOrg(o, days, since, until, !!range) }
        catch (e: any) { warnings.push(`${ORGS[o].name}: ${e?.message ?? String(e)}`); return null }
      }))
      const ok = parts.filter((p): p is NonNullable<typeof p> => !!p)
      if (!off) setS({ loading: false, error: null, warnings, orders: ok.flatMap((p) => p.orders), products: ok.flatMap((p) => p.products), top: ok.flatMap((p) => p.top), sources: ok.map((p) => p.info), updatedAt: new Date() })
      if (!off) setBusy(false)
    })()
    return () => { off = true }
  }, [days, only?.join(','), tick, range?.from, range?.to])

  return useMemo(() => ({ ...s, busy, refresh: () => setTick((t) => t + 1) }), [s, busy])
}

export function RefreshRow({ live }: { live: { busy: boolean; updatedAt: Date | null; refresh: () => void } }) {
  return (
    <div className="flex items-center gap-3 mb-3 text-xs text-muted">
      <button onClick={live.refresh} disabled={live.busy} className={`${btnGhost} !text-xs inline-flex items-center gap-1.5`}>
        <RefreshCw size={14} className={live.busy ? 'animate-spin' : ''} /> Refresh
      </button>
      {live.updatedAt && <span>Updated {live.updatedAt.toLocaleTimeString()} · refreshes every 30 s</span>}
    </div>
  )
}

/* ---------- Filters ---------- */

export function FilterBar({ f, setF, lockOrg }: { f: Filter; setF: (f: Filter) => void; lockOrg?: OrgId }) {
  const iso = (d: Date) => d.toLocaleDateString('en-CA')
  const today = iso(new Date())
  const span = (from: string, to: string) => Math.max(1, Math.round((+new Date(to + 'T00:00:00') - +new Date(from + 'T00:00:00')) / DAY) + 1)
  const setRange = (from: string, to: string) => setF({ ...f, from, to, days: span(from, to) })
  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      <select value={lockOrg ?? f.org} disabled={!!lockOrg} onChange={(e) => setF({ ...f, org: e.target.value as Filter['org'] })} className={selectCls} aria-label="Organization">
        {!lockOrg && <option value="all">All organizations</option>}
        {(lockOrg ? [lockOrg] : ORG_IDS).map((o) => <option key={o} value={o}>{ORGS[o].name}</option>)}
      </select>
      <select
        value={f.from ? 'custom' : String(f.days)}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'custom') setRange(iso(new Date(Date.now() - 29 * DAY)), today)
          else setF({ ...f, from: undefined, to: undefined, days: Number(v) })
        }}
        className={selectCls}
        aria-label="Date range"
      >
        <option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option>
        <option value="90">Last 90 days</option>
        <option value="365">Last 12 months</option>
        <option value="custom">Custom range</option>
      </select>
      <select value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value as Metric })} className={selectCls} aria-label="Metric">
        <option value="revenue">Revenue</option>
        <option value="sales">Sales</option>
      </select>
      {f.from && f.to && (
        <div className="flex items-center gap-2 text-sm">
          <input type="date" value={f.from} max={f.to} onChange={(e) => e.target.value && setRange(e.target.value, f.to!)} className="h-9 rounded-lg bg-card shadow-card px-2" aria-label="From date" />
          <span className="text-muted">to</span>
          <input type="date" value={f.to} min={f.from} max={today} onChange={(e) => e.target.value && setRange(f.from!, e.target.value)} className="h-9 rounded-lg bg-card shadow-card px-2" aria-label="To date" />
        </div>
      )}
    </div>
  )
}

/* ---------- Overview (live data) ---------- */

export function Overview({ f, setF, lockOrg, name, readOnly }: { f: Filter; setF: (f: Filter) => void; lockOrg?: OrgId; name?: string; readOnly?: boolean }) {
  const orgs = lockOrg ? [lockOrg] : f.org === 'all' ? ORG_IDS : [f.org]
  const isRev = f.metric === 'revenue'
  const range = f.from && f.to ? { from: +new Date(f.from + 'T00:00:00'), to: +new Date(f.to + 'T00:00:00') + DAY } : undefined
  const live = useLive(f.days, lockOrg ? [lockOrg] : undefined, range)
  const [po, setPo] = useState<string[]>([])
  const [showAll, setShowAll] = useState(false)

  const m = useMemo(() => {
    const end = range ? range.to : Date.now()
    const len = range ? range.to - range.from : f.days * DAY
    const start = end - len
    const prevStart = start - len
    const mine = live.orders.filter((r) => orgs.includes(r.org!))
    const cur = mine.filter((r) => { const t = +new Date(r.created_at); return t >= start && t < end })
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
    const nDays = Math.max(1, Math.round(len / DAY))
    const lastDay = range ? range.to - DAY : end
    for (let i = nDays - 1; i >= 0; i--) {
      const d = new Date(lastDay - i * DAY)
      revBuckets.set(dayKey(d), { date: dayLabel(d), ...zero() })
      cntBuckets.set(dayKey(d), { date: dayLabel(d), ...zero() })
    }
    for (const r of cur) {
      const o = r.org!
      const k = dayKey(new Date(r.created_at))
      if (revBuckets.has(k)) { revBuckets.get(k)[o] += Number(r.total); cntBuckets.get(k)[o] += 1 }
    }

    const low = live.products
      .filter((p) => orgs.includes(p.org!) && p.stock <= p.reorder_level)
      .map((p) => ({ sku: p.id, item: p.name, org: p.org!, qty: p.stock, reorder: p.reorder_level }))

    return {
      cur: stat(cur), prev: stat(prev),
      revSeries: [...revBuckets.values()], cntSeries: [...cntBuckets.values()],
      low, recent: [...cur].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 8).map((r) => ({ ...r, org: r.org! })),
      recentAll: [...cur].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 100).map((r) => ({ ...r, org: r.org! })),
      top: live.top.filter((t) => orgs.includes(t.org!)).map((t) => ({ name: t.name, org: t.org!, revenue: Number(t.revenue), qty: Number(t.qty) })),
    }
  }, [live, f.days, f.org, lockOrg, f.from, f.to])

  const series = isRev ? m.revSeries : m.cntSeries
  const byOrg = orgs.map((o) => ({ name: ORGS[o].short, org: o, value: series.reduce((s: number, r: any) => s + (r[o] as number), 0) }))
  const fmt = isRev ? peso : count
  const short = isRev ? pesoK : (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))
  const label = isRev ? 'Revenue' : 'Sales'
  const low = m.low
  const products = m.top.map((p) => ({ ...p, value: p.qty })).sort((a, b) => b.value - a.value).slice(0, 8)
  const unitsFmt = (v: number) => `${Math.round(v).toLocaleString()} sold`
  const listH = Math.max(products.length * 34 + 20, 260) // top-selling chart and low-stock list share this height
  const avgNow = m.cur.rev / Math.max(m.cur.n, 1)
  const avgPrev = m.prev.rev / Math.max(m.prev.n, 1)

  return (
    <>
      <PageHead title={`Good morning${name ? ', ' + name.split(/[ @]/)[0] : ''}`} sub={lockOrg ? ORGS[lockOrg].name : 'All organizations'} />
      <FilterBar f={f} setF={setF} lockOrg={lockOrg} />

      {live.loading && <p className="text-sm text-muted mb-3">Loading data from Supabase…</p>}
      <RefreshRow live={live} />
      {!lockOrg && live.sources.length > 0 && (
        <details className="text-xs text-muted mb-3">
          <summary className="cursor-pointer">Data sources</summary>
          <ul className="mt-1 space-y-0.5">
            {live.sources.map((x) => <li key={x.org}>{ORGS[x.org].name}: {x.source} · {x.count} orders loaded · newest {x.newest ? new Date(x.newest).toLocaleString() : 'none'}</li>)}
          </ul>
        </details>
      )}
      {live.error && <p className="text-sm text-red-600 mb-3">Could not load data: {live.error}</p>}
      {live.warnings.map((w) => <p key={w} className="text-sm text-amber-600 mb-1">Could not reach {w}</p>)}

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
        <Card title={`${label} trend`} sub={f.from ? `Daily ${label.toLowerCase()} · ${f.from} to ${f.to}` : `Daily ${label.toLowerCase()} · last ${f.days} days`} className="xl:col-span-2">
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
        <Card title="Top-selling products & services" sub="By sales" className="lg:col-span-3">
          {products.length ? (
            <div style={{ height: listH }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
                <BarChart data={products} layout="vertical" margin={{ left: 0, right: 16 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={170} tick={{ ...axis, fill: 'var(--fg)' }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'var(--soft)' }} content={<ChartTip fmt={unitsFmt} />} />
                  <Bar dataKey="value" name="Sales" radius={[0, 6, 6, 0]} barSize={16}>
                    {products.map((p) => <Cell key={p.name} fill={ORGS[p.org].color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No product sales yet" body={f.from ? 'Top-selling products works with the preset ranges. Pick Last 7, 30, 90 days or 12 months to see it.' : 'Sales will appear here once orders are recorded for this organization.'} />}
        </Card>
        <Card title="Low-stock alerts" sub="At or below reorder level" className="lg:col-span-2">
          {low.length ? (
            <ul className="space-y-5 overflow-y-auto pr-1" style={{ maxHeight: listH }}>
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
                    {!readOnly && <button disabled={done} onClick={() => setPo([...po, i.sku])} className={`mt-2.5 w-full justify-center ${done ? `${btnGhost} text-emerald-600` : btnPrimary} !py-1.5 !text-xs`}>
                      {done ? <><Check size={14} /> PO drafted</> : <><Plus size={14} /> Create purchase order</>}
                    </button>}
                  </li>
                )
              })}
            </ul>
          ) : <Empty title="All stocked up" body="No items are below their reorder level." />}
        </Card>
      </div>

      {/* NOTE: still sample data (the SALES estimates in ../data) */}
      <SalesTable orgs={orgs} />

      <Card title="Recent orders" sub={showAll ? `Latest ${m.recentAll.length} orders in this period` : undefined} action={<button onClick={() => setShowAll(!showAll)} className={btnGhost}>{showAll ? 'Show less' : 'View all'}</button>}>
        <div className={showAll ? 'max-h-[30rem] overflow-y-auto' : ''}>
          <LiveOrdersTable rows={showAll ? m.recentAll : m.recent} />
        </div>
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
              <td className={`${td} pl-5 tabular-nums font-medium`}>{/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(o.id) ? o.id.slice(0, 8) : o.id}</td>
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

/* ---------- Organization pages (live data) ---------- */

type Viz = { title: string; sub: string; kind: 'bar' | 'hbar' | 'donut' | 'area' | 'stack'; data: any[]; keys?: { k: string; n: string; c: string }[]; fmt?: (v: number) => string }

const INK = 'var(--fg)'
const GRAY = '#A8A29E'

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
            <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={150} tick={{ ...axis, fill: 'var(--fg)' }} tickLine={false} axisLine={false} />{tip}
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

export function OrgPage({ org, restricted }: { org: OrgId; restricted?: boolean }) {
  const o = ORGS[org]
  const DAYS = 30
  const live = useLive(DAYS, restricted ? [org] : undefined)
  const [showAll, setShowAll] = useState(false)

  const m = useMemo(() => {
    const now = Date.now()
    const start = now - DAYS * DAY
    const prevStart = now - DAYS * 2 * DAY
    const inRange = (r: DbOrder, a: number, b: number) => { const t = +new Date(r.created_at); return t >= a && t < b }
    const rev = (rows: DbOrder[]) => rows.reduce((s, r) => s + Number(r.total), 0)

    const mine = live.orders.filter((r) => r.org === org)
    const cur = mine.filter((r) => inRange(r, start, now + DAY))
    const prev = mine.filter((r) => inRange(r, prevStart, start))

    // Rank among the four businesses by revenue in the last 30 days
    const totals = ORG_IDS.map((id) => ({ id, v: rev(live.orders.filter((r) => r.org === id && inRange(r, start, now + DAY))) }))
    totals.sort((a, b) => b.v - a.v)
    const rank = totals.findIndex((t) => t.id === org) + 1

    // Daily revenue
    const buckets = new Map<string, { name: string; v: number }>()
    for (let i = DAYS - 1; i >= 0; i--) { const d = new Date(now - i * DAY); buckets.set(dayKey(d), { name: dayLabel(d), v: 0 }) }
    for (const r of cur) { const b = buckets.get(dayKey(new Date(r.created_at))); if (b) b.v += Number(r.total) }

    // Orders by status, as percentages
    const counts = new Map<string, number>()
    for (const r of cur) counts.set(r.status, (counts.get(r.status) ?? 0) + 1)
    const palette = [o.color, INK, GRAY, 'var(--primary)']
    const status = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
      .map(([name, n], i) => ({ name: name.replace(/_/g, ' '), v: Math.round((n / (cur.length || 1)) * 100), c: palette[i] }))

    const top = live.top.filter((t) => t.org === org).map((t) => ({ name: t.name, v: Number(t.revenue) })).sort((a, b) => b.v - a.v).slice(0, 6)

    return { revNow: rev(cur), revPrev: rev(prev), n: cur.length, rank, daily: [...buckets.values()], status, top, recent: [...cur].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 10).map((r) => ({ ...r, org })), recentAll: [...cur].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 100).map((r) => ({ ...r, org })) }
  }, [live, org])

  const d = pct(m.revNow, m.revPrev)
  const kpis: [string, string, number, string][] = [
    ['Monthly sales', pesoK(m.revNow), d, 'last 30 days'],
    ['Per day', peso(Math.round(m.revNow / DAYS)), d, 'average'],
    ['Per year', pesoK(m.revNow * 12), d, 'projected'],
    restricted ? ['Orders', String(m.n), 0, 'last 30 days'] : ['Rank', `#${m.rank} of ${ORG_IDS.length}`, 0, 'by last 30 days'],
  ]
  const warn = live.warnings.filter((w) => w.startsWith(o.name))

  return (
    <>
      <PageHead title={o.name} />
      {live.loading && <p className="text-sm text-muted mb-3">Loading data…</p>}
      <RefreshRow live={live} />
      {warn.map((w) => <p key={w} className="text-sm text-amber-600 mb-1">Could not reach {w}</p>)}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        {kpis.map(([l, v, dl, h]) => <Kpi key={l} label={l} value={v} delta={dl} hint={h} goodWhenUp icon={<span className="size-2.5 rounded-full" style={{ background: o.color }} />} />)}
      </div>
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 mb-4">
        <Card title="Daily revenue" sub="Last 30 days" className="lg:col-span-2">
          <VizChart v={{ title: 'Revenue', sub: '', kind: 'area', fmt: peso, data: m.daily }} color={o.color} />
        </Card>
        <Card title="Top products" sub="By revenue, last 30 days">
          {m.top.length
            ? <VizChart v={{ title: 'Revenue', sub: '', kind: 'hbar', fmt: peso, data: m.top }} color={o.color} />
            : <Empty title="No product sales yet" body="Products appear here once this business shares its order items." />}
        </Card>
        <Card title="Orders by status" sub="Share of orders, last 30 days">
          {m.status.length
            ? <VizChart v={{ title: 'Status', sub: '', kind: 'donut', fmt: (v) => v + '%', data: m.status }} color={o.color} />
            : <Empty title="No orders yet" body="Orders from the last 30 days will appear here." />}
        </Card>
      </div>
      <Card title="Recent orders" sub={showAll ? `Latest ${m.recentAll.length} orders in the last 30 days` : undefined} action={<button onClick={() => setShowAll(!showAll)} className={btnGhost}>{showAll ? 'Show less' : 'View all'}</button>}>
        <div className={showAll ? 'max-h-[30rem] overflow-y-auto' : ''}>
          <LiveOrdersTable rows={showAll ? m.recentAll : m.recent} />
        </div>
      </Card>
    </>
  )
}
