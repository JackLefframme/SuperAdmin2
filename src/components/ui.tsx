import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Inbox } from 'lucide-react'
import { ORGS, type OrgId, type Status } from '../data'

export function Card({ title, sub, action, children, className = '' }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`bg-card rounded-lg shadow-card p-5 min-w-0 ${className}`}>
      {title && (
        <header className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-[15px] font-semibold">{title}</h3>
            {sub && <p className="text-xs text-muted mt-0.5">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function OrgTag({ org }: { org: OrgId }) {
  const o = ORGS[org]
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap">
      <span className="size-2 rounded-full" style={{ background: o.color }} />
      {o.short}
    </span>
  )
}

const GREEN = '#059669'
const AMBER = '#D97706'
const RED = '#DC2626'
const BLUE = '#0284C7'
const GRAY = '#78716C'
const STATUS_COLOR: Record<string, string> = {
  Pending: GRAY, Designing: BLUE, Printing: 'var(--fg)', Ready: AMBER, Completed: GREEN, Cancelled: RED,
  OK: GREEN, Low: AMBER, Critical: RED,
  Active: GREEN, Invited: BLUE, Suspended: RED,
  Delivered: GREEN, 'In transit': 'var(--fg)', Delayed: RED,
}
export function Badge({ s }: { s: Status | string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap">
      <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s] ?? GRAY }} />
      {s}
    </span>
  )
}

export function Kpi({ label, value, delta, goodWhenUp = true, hint, icon }: { label: string; value: string; delta: number; goodWhenUp?: boolean; hint: string; icon: ReactNode }) {
  const up = delta >= 0
  const good = up === goodWhenUp
  return (
    <div className="bg-card rounded-lg shadow-card p-5 min-w-0">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{label}</span>
        <span className="text-primary">{icon}</span>
      </div>
      <div className="mt-3 text-[28px] leading-none font-bold tabular-nums">{value}</div>
      <div className="mt-3 flex items-center gap-2 text-xs">
        <span className={`inline-flex items-center gap-0.5 font-semibold ${good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
          {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {Math.abs(delta).toFixed(1)}%
        </span>
        <span className="text-muted">{hint}</span>
      </div>
    </div>
  )
}

export function ChartTip({ active, payload, label, fmt = (v: number) => String(v) }: { active?: boolean; payload?: any[]; label?: string; fmt?: (v: number) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg bg-card px-3 py-2 shadow-card text-xs min-w-36">
      {label && <div className="font-semibold mb-1.5">{label}</div>}
      {payload.map((p) => (
        <div key={p.dataKey ?? p.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-2 rounded-full" style={{ background: p.payload?.fill ?? p.color ?? p.fill }} />
            {p.name}
          </span>
          <span className="font-medium tabular-nums">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid place-items-center text-center py-10 px-4">
      <Inbox size={22} className="text-muted mb-3" />
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted mt-1 max-w-64">{body}</p>
    </div>
  )
}

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="font-serif text-2xl md:text-[30px] font-bold">{title}</h1>
        {sub && <p className="text-sm text-muted mt-1 max-w-2xl">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors'
export const btnPrimary = `${btn} bg-primary text-white hover:bg-primary-hover`
export const btnGhost = `${btn} bg-soft hover:bg-line`
export const field = 'h-10 rounded-lg bg-soft px-3 text-sm outline-none focus:ring-2 focus:ring-primary'
export const th = 'text-left text-xs font-medium text-muted px-3 py-2.5 whitespace-nowrap'
export const td = 'px-3 py-3 border-t border-line whitespace-nowrap'
export const axis = { fontSize: 11, fill: 'var(--muted)' }
