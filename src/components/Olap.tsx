import { useEffect, useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, RefreshCw } from 'lucide-react'
import { ORGS, ORG_IDS, peso, type OrgId } from '../data'
import { ORDER_CAP, fetchOrgOrders, type DbOrder } from './Analytics'
import { Card, ChartTip, Empty, PageHead, axis, btnGhost, td, th } from './ui'

type Dim = 'org' | 'time' | 'status' | 'weekday' | 'hour' | 'none'
type Measure = 'revenue' | 'orders' | 'aov' | 'turnaround'
type Level = 'year' | 'quarter' | 'month' | 'day'
type Path = { year?: number; quarter?: number; month?: number }
type Acc = { sum: number; n: number; tSum: number; tN: number }

const DAY = 86400000
const DIMS: [Dim, string][] = [['org', 'Business'], ['time', 'Time'], ['status', 'Status'], ['weekday', 'Day of week'], ['hour', 'Hour of day']]
const MEASURES: [Measure, string][] = [['revenue', 'Revenue'], ['orders', 'Orders'], ['aov', 'Average order value'], ['turnaround', 'Average turnaround']]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const NEXT: Record<Level, Level | null> = { year: 'quarter', quarter: 'month', month: 'day', day: null }
const selectCls = 'h-9 rounded-lg bg-card shadow-card px-3 text-sm font-medium'

const newAcc = (): Acc => ({ sum: 0, n: 0, tSum: 0, tN: 0 })
const normStatus = (s: string) => s.toLowerCase().replace(/_/g, ' ').trim()
const turn = (o: DbOrder) => {
  if (!o.ready_at) return null
  const m = (+new Date(o.ready_at) - +new Date(o.created_at)) / 60000
  return m >= 0 && m < 43200 ? m : null // ignore finish times that are negative or older than 30 days
}
const value = (a: Acc | undefined, m: Measure): number | null => {
  if (!a) return null
  if (m === 'revenue') return a.sum
  if (m === 'orders') return a.n
  if (m === 'aov') return a.n ? a.sum / a.n : null
  return a.tN ? a.tSum / a.tN : null
}
const fmt = (v: number | null, m: Measure) => (v === null ? '—' : m === 'orders' ? Math.round(v).toLocaleString() : m === 'turnaround' ? `${Math.round(v).toLocaleString()} min` : peso(v))

const timeKey = (d: Date, level: Level) => {
  const y = d.getFullYear(), mo = d.getMonth()
  if (level === 'year') return `${y}`
  if (level === 'quarter') return `${y}-Q${Math.floor(mo / 3) + 1}`
  if (level === 'month') return `${y}-${String(mo + 1).padStart(2, '0')}`
  return `${y}-${String(mo + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const timeLabel = (key: string, level: Level) => {
  if (level === 'year') return key
  const p = key.split('-')
  if (level === 'quarter') return `${p[1]} ${p[0]}`
  if (level === 'month') return `${MONTHS[+p[1] - 1]} ${p[0]}`
  return `${MONTHS[+p[1] - 1]} ${+p[2]}, ${p[0]}`
}

export function Olap({ lockOrg }: { lockOrg?: OrgId }) {
  const allowed = useMemo(() => (lockOrg ? [lockOrg] : ORG_IDS), [lockOrg])
  const today = new Date().toLocaleDateString('en-CA')
  const [period, setPeriod] = useState<'90' | '365' | 'all' | 'custom'>('365')
  const [from, setFrom] = useState(new Date(Date.now() - 29 * DAY).toLocaleDateString('en-CA'))
  const [to, setTo] = useState(today)
  const [orgSet, setOrgSet] = useState<OrgId[]>(allowed)
  const [status, setStatus] = useState('All')
  const [rowDim, setRowDim] = useState<Dim>('time')
  const [colDim, setColDim] = useState<Dim>('org')
  const [measure, setMeasure] = useState<Measure>('revenue')
  const [level, setLevel] = useState<Level>('year')
  const [path, setPath] = useState<Path>({})

  const [orders, setOrders] = useState<DbOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [warnings, setWarnings] = useState<string[]>([])
  const [capped, setCapped] = useState<string[]>([])
  const [updated, setUpdated] = useState<Date | null>(null)
  const [nonce, setNonce] = useState(0)
  const reqId = useRef(0)

  const range = useMemo(() => {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0)
    if (period === 'all') return { from: new Date(2000, 0, 1).getTime(), to: t0.getTime() + DAY }
    if (period === 'custom') return { from: +new Date(from + 'T00:00:00'), to: +new Date(to + 'T00:00:00') + DAY }
    return { from: t0.getTime() - (Number(period) - 1) * DAY, to: t0.getTime() + DAY }
  }, [period, from, to])
  const rangeOk = range.to > range.from

  // Load the orders for the chosen period (everything else is calculated in the browser)
  useEffect(() => {
    const id = ++reqId.current
    if (!rangeOk) { setOrders([]); setLoading(false); return }
    setLoading(true)
    ;(async () => {
      const warns: string[] = []
      const caps: string[] = []
      const parts = await Promise.all(allowed.map(async (o) => {
        try {
          const rows = await fetchOrgOrders(o, new Date(range.from).toISOString(), new Date(range.to).toISOString())
          if (rows.length >= ORDER_CAP) caps.push(ORGS[o].name)
          return rows
        } catch (e: any) { warns.push(`${ORGS[o].name}: ${e?.message ?? String(e)}`); return [] as DbOrder[] }
      }))
      if (id !== reqId.current) return
      setOrders(parts.flat())
      setWarnings(warns)
      setCapped(caps)
      setUpdated(new Date())
      setLoading(false)
    })()
  }, [range.from, range.to, rangeOk, allowed, nonce])

  const base = useMemo(() => orders.map((o) => ({ o, d: new Date(o.created_at) })), [orders])
  const statuses = useMemo(() => Array.from(new Set(base.map((x) => normStatus(x.o.status)))).sort(), [base])
  const filtered = useMemo(() => base.filter(({ o, d }) =>
    orgSet.includes(o.org!) &&
    (status === 'All' || normStatus(o.status) === status) &&
    (path.year === undefined || d.getFullYear() === path.year) &&
    (path.quarter === undefined || Math.floor(d.getMonth() / 3) + 1 === path.quarter) &&
    (path.month === undefined || d.getMonth() + 1 === path.month)), [base, orgSet, status, path])

  const keyOf = (o: DbOrder, d: Date, dim: Dim) =>
    dim === 'org' ? o.org! : dim === 'time' ? timeKey(d, level) : dim === 'status' ? normStatus(o.status)
      : dim === 'weekday' ? String(d.getDay()) : dim === 'hour' ? String(d.getHours()) : 'All'
  const labelOf = (key: string, dim: Dim) =>
    dim === 'org' ? ORGS[key as OrgId].name : dim === 'time' ? timeLabel(key, level) : dim === 'weekday' ? WEEKDAYS[+key]
      : dim === 'hour' ? `${key}:00` : dim === 'none' ? 'All orders' : key.replace(/^./, (c) => c.toUpperCase())

  const pivot = useMemo(() => {
    const cells = new Map<string, Acc>(), rowT = new Map<string, Acc>(), colT = new Map<string, Acc>()
    const grand = newAcc()
    const add = (a: Acc, o: DbOrder) => { a.sum += Number(o.total); a.n++; const t = turn(o); if (t !== null) { a.tSum += t; a.tN++ } }
    for (const { o, d } of filtered) {
      const rk = keyOf(o, d, rowDim)
      const ck = colDim === 'none' ? 'All' : keyOf(o, d, colDim)
      const cell = cells.get(rk + '|' + ck) ?? newAcc(); add(cell, o); cells.set(rk + '|' + ck, cell)
      const r = rowT.get(rk) ?? newAcc(); add(r, o); rowT.set(rk, r)
      const c = colT.get(ck) ?? newAcc(); add(c, o); colT.set(ck, c)
      add(grand, o)
    }
    const order = (keys: string[], dim: Dim, totals: Map<string, Acc>) =>
      [...keys].sort((a, b) =>
        dim === 'org' ? ORG_IDS.indexOf(a as OrgId) - ORG_IDS.indexOf(b as OrgId)
          : dim === 'weekday' || dim === 'hour' ? +a - +b
            : dim === 'status' ? (totals.get(b)?.n ?? 0) - (totals.get(a)?.n ?? 0)
              : a.localeCompare(b))
    return { cells, rowT, colT, grand, rowKeys: order([...rowT.keys()], rowDim, rowT), colKeys: order([...colT.keys()], colDim, colT) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, rowDim, colDim, level])

  const maxCell = Math.max(1, ...pivot.rowKeys.flatMap((r) => pivot.colKeys.map((c) => value(pivot.cells.get(r + '|' + c), measure) ?? 0)))
  const timeAxis: 'row' | 'col' | null = rowDim === 'time' ? 'row' : colDim === 'time' ? 'col' : null
  const canDrill = timeAxis !== null && NEXT[level] !== null

  const drill = (key: string) => {
    if (level === 'year') { setPath({ year: +key }); setLevel('quarter') }
    else if (level === 'quarter') { const [y, q] = key.split('-Q'); setPath({ year: +y, quarter: +q }); setLevel('month') }
    else if (level === 'month') { const [y, m] = key.split('-'); setPath({ year: +y, quarter: Math.floor((+m - 1) / 3) + 1, month: +m }); setLevel('day') }
  }
  const crumbs: { label: string; go: () => void }[] = [{ label: 'All years', go: () => { setPath({}); setLevel('year') } }]
  if (path.year !== undefined) crumbs.push({ label: String(path.year), go: () => { setPath({ year: path.year }); setLevel('quarter') } })
  if (path.quarter !== undefined) crumbs.push({ label: `Q${path.quarter}`, go: () => { setPath({ year: path.year, quarter: path.quarter }); setLevel('month') } })
  if (path.month !== undefined) crumbs.push({ label: MONTHS[path.month - 1], go: () => { setLevel('day') } })

  const pickRow = (d: Dim) => { setRowDim(d); if (colDim === d) setColDim('none') }
  const pickCol = (d: Dim) => { setColDim(d); if (rowDim === d) setRowDim(d === 'org' ? 'time' : 'org') }
  const toggleOrg = (o: OrgId) => setOrgSet((cur) => (cur.includes(o) ? (cur.length > 1 ? cur.filter((x) => x !== o) : cur) : [...cur, o]))

  const chartData = pivot.rowKeys.map((rk) => ({ name: labelOf(rk, rowDim), key: rk, v: value(pivot.rowT.get(rk), measure) ?? 0 }))

  const exportCsv = () => {
    const num = (v: number | null) => (v === null ? '' : Math.round(v * 100) / 100)
    const lines: (string | number)[][] = [
      [DIMS.find((d) => d[0] === rowDim)![1], ...pivot.colKeys.map((c) => labelOf(c, colDim)), 'Total'],
      ...pivot.rowKeys.map((r) => [labelOf(r, rowDim), ...pivot.colKeys.map((c) => num(value(pivot.cells.get(r + '|' + c), measure))), num(value(pivot.rowT.get(r), measure))]),
      ['Total', ...pivot.colKeys.map((c) => num(value(pivot.colT.get(c), measure))), num(value(pivot.grand, measure))],
    ]
    const csv = lines.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `printhub-${measure}-by-${rowDim}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const head = 'px-3 py-2 text-xs font-semibold text-muted text-right whitespace-nowrap'
  const drillCls = canDrill ? 'cursor-pointer underline decoration-dotted hover:text-primary' : ''

  return (
    <>
      <PageHead title="Analytics" sub="Slice, dice, pivot, roll up and drill down your sales." />

      <Card title="Controls" className="mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className={selectCls} aria-label="Period">
            <option value="90">Last 90 days</option>
            <option value="365">Last 12 months</option>
            <option value="all">All time</option>
            <option value="custom">Custom range</option>
          </select>
          {period === 'custom' && (
            <div className="flex items-center gap-2 text-sm">
              <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-9 rounded-lg bg-card shadow-card px-2" aria-label="From date" />
              <span className="text-muted">to</span>
              <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-9 rounded-lg bg-card shadow-card px-2" aria-label="To date" />
            </div>
          )}
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls} aria-label="Status">
            <option value="All">All statuses</option>
            {statuses.map((s) => <option key={s} value={s}>{s.replace(/^./, (c) => c.toUpperCase())}</option>)}
          </select>
          <button onClick={() => setNonce((n) => n + 1)} disabled={loading} className={`${btnGhost} inline-flex items-center gap-1.5 !text-xs`}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh</button>
          <button onClick={exportCsv} disabled={!pivot.rowKeys.length} className={`${btnGhost} inline-flex items-center gap-1.5 !text-xs`}><Download size={14} /> Export CSV</button>
          {updated && <span className="text-xs text-muted">Loaded {updated.toLocaleTimeString()}</span>}
        </div>

        {!lockOrg && (
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-xs font-semibold text-muted mr-1">Businesses</span>
            {ORG_IDS.map((o) => (
              <button key={o} onClick={() => toggleOrg(o)} className={`h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${orgSet.includes(o) ? 'bg-card shadow-card' : 'opacity-40'}`}>
                <span className="size-2 rounded-full" style={{ background: ORGS[o].color }} />{ORGS[o].name}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">Rows
            <select value={rowDim} onChange={(e) => pickRow(e.target.value as Dim)} className={selectCls}>{DIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">Columns
            <select value={colDim} onChange={(e) => pickCol(e.target.value as Dim)} className={selectCls}><option value="none">None</option>{DIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">Measure
            <select value={measure} onChange={(e) => setMeasure(e.target.value as Measure)} className={selectCls}>{MEASURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        </div>

        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer">What can I do here?</summary>
          <ul className="mt-2 space-y-1 list-disc pl-5">
            <li><b>Slice:</b> keep one business or one status.</li>
            <li><b>Dice:</b> combine several filters, like two businesses in one quarter.</li>
            <li><b>Pivot:</b> swap what goes in rows and columns.</li>
            <li><b>Drill down:</b> with Time as rows or columns, click a year to see its quarters, then a quarter for its months, then a month for its days.</li>
            <li><b>Roll up:</b> click a step in the path above the table to go back up.</li>
          </ul>
        </details>
      </Card>

      {!rangeOk && <p className="text-sm text-primary mb-3">The start date must be before the end date.</p>}
      {warnings.map((w) => <p key={w} className="text-sm text-amber-600 mb-1">Could not reach {w}</p>)}
      {capped.length > 0 && <p className="text-xs text-amber-600 mb-2">Large period: only the newest {ORDER_CAP.toLocaleString()} orders were loaded for {capped.join(', ')}. Choose a shorter period for exact totals.</p>}

      {timeAxis && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3 text-sm">
          <span className="text-xs font-semibold text-muted mr-1">Path</span>
          {crumbs.map((c, i) => (
            <span key={c.label} className="inline-flex items-center gap-1.5">
              {i > 0 && <span className="text-muted">›</span>}
              <button onClick={c.go} className={i === crumbs.length - 1 && NEXT[level] === null ? 'font-semibold' : 'underline decoration-dotted hover:text-primary'}>{c.label}</button>
            </span>
          ))}
          <span className="text-xs text-muted ml-2">Showing {level === 'year' ? 'years' : level === 'quarter' ? 'quarters' : level === 'month' ? 'months' : 'days'}{canDrill ? ' · click a heading to drill down' : ''}</span>
        </div>
      )}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-3 mb-4">
        {([['Orders', Math.round(pivot.grand.n).toLocaleString()], ['Revenue', peso(pivot.grand.sum)], ['Average order value', pivot.grand.n ? peso(pivot.grand.sum / pivot.grand.n) : '—']] as const).map(([l, v]) => (
          <div key={l} className="rounded-lg bg-card shadow-card p-4"><p className="text-sm text-muted">{l}</p><p className="text-2xl font-semibold mt-1">{v}</p></div>
        ))}
      </div>

      <Card title="Pivot table" sub={`${MEASURES.find((m) => m[0] === measure)![1]} by ${DIMS.find((d) => d[0] === rowDim)![1].toLowerCase()}${colDim !== 'none' ? ` and ${DIMS.find((d) => d[0] === colDim)![1].toLowerCase()}` : ''}`} className="mb-4">
        {loading && !orders.length ? <p className="text-sm text-muted py-6">Loading orders…</p> : !pivot.rowKeys.length ? <Empty title="No orders match" body="Try a longer period, another status, or switch more businesses on." /> : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={`${th} pl-5`}>{DIMS.find((d) => d[0] === rowDim)![1]}</th>
                  {pivot.colKeys.map((c) => (
                    <th key={c} className={`${head} ${timeAxis === 'col' ? drillCls : ''}`} onClick={timeAxis === 'col' && canDrill ? () => drill(c) : undefined}>{labelOf(c, colDim)}</th>
                  ))}
                  <th className={`${head} pr-5`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {pivot.rowKeys.map((r) => (
                  <tr key={r} className="hover:bg-soft">
                    <td className={`${td} pl-5 font-medium whitespace-nowrap ${timeAxis === 'row' ? drillCls : ''}`} onClick={timeAxis === 'row' && canDrill ? () => drill(r) : undefined}>
                      {rowDim === 'org' && <span className="inline-block size-2 rounded-full mr-2" style={{ background: ORGS[r as OrgId].color }} />}{labelOf(r, rowDim)}
                    </td>
                    {pivot.colKeys.map((c) => {
                      const v = value(pivot.cells.get(r + '|' + c), measure)
                      return <td key={c} className={`${td} text-right tabular-nums`} style={v ? { background: `rgba(220, 38, 38, ${0.04 + 0.3 * (v / maxCell)})` } : undefined}>{fmt(v, measure)}</td>
                    })}
                    <td className={`${td} pr-5 text-right tabular-nums font-semibold`}>{fmt(value(pivot.rowT.get(r), measure), measure)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className={`${td} pl-5`}>Total</td>
                  {pivot.colKeys.map((c) => <td key={c} className={`${td} text-right tabular-nums`}>{fmt(value(pivot.colT.get(c), measure), measure)}</td>)}
                  <td className={`${td} pr-5 text-right tabular-nums`}>{fmt(value(pivot.grand, measure), measure)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {pivot.rowKeys.length > 0 && (
        <Card title="Chart" sub={`${MEASURES.find((m) => m[0] === measure)![1]} by ${DIMS.find((d) => d[0] === rowDim)![1].toLowerCase()}, all columns combined`}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
              <BarChart data={chartData} margin={{ left: -4, right: 8 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} interval={chartData.length > 14 ? 'preserveStartEnd' : 0} />
                <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(n) => (n >= 1000000 ? `${n / 1000000}M` : n >= 1000 ? `${n / 1000}k` : n)} />
                <Tooltip cursor={{ fill: 'var(--soft)' }} content={<ChartTip fmt={(v: number) => fmt(v, measure)} />} />
                <Bar dataKey="v" name={MEASURES.find((m) => m[0] === measure)![1]} radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {chartData.map((d) => <Cell key={d.key} fill={rowDim === 'org' ? ORGS[d.key as OrgId].color : 'var(--primary)'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </>
  )
}
