import { useEffect, useState, type ReactNode } from 'react'
import { Bell, Boxes, KanbanSquare, LayoutGrid, Menu, Moon, Printer, Search, Settings as Cog, Sun, Users as UsersIcon, X, Layers } from 'lucide-react'
import { ORGS, ORG_IDS, type OrgId } from './data'
import { Login, ProfileMenu, ProfilePage, initials } from './components/Account'
import { useAuth, NoAccess, Splash } from './auth'
import { Overview, OrgPage, type Filter } from './components/Analytics'
import { Inventory, Queue, Settings, Users } from './components/Operations'
import { Olap } from './components/Olap'

type Page = 'overview' | OrgId | 'queue' | 'inventory' | 'users' | 'settings' | 'profile' | 'olap'

const NAV: { group: string; items: { id: Page; label: string; icon?: ReactNode; dot?: string; badge?: string }[] }[] = [
  { group: 'Analytics', items: [{ id: 'overview', label: 'Overview', icon: <LayoutGrid size={17} /> }, { id: 'olap', label: 'Analytics (OLAP)', icon: <Layers size={17} /> }] },
  { group: 'Organizations', items: ORG_IDS.map((o) => ({ id: o, label: ORGS[o].name, dot: ORGS[o].color })) },
  {
    group: 'Operations',
    items: [
      { id: 'queue', label: 'Production Queue', icon: <KanbanSquare size={17} /> },
      { id: 'inventory', label: 'Inventory & Suppliers', icon: <Boxes size={17} /> },
      { id: 'users', label: 'Users & Roles', icon: <UsersIcon size={17} /> },
      { id: 'settings', label: 'Settings', icon: <Cog size={17} /> },
    ],
  },
]

const ALERTS = [
  { id: 1, tag: `${ORGS.sticker.name} · Stock`, color: ORGS.sticker.color, text: 'Tarpaulin Roll 10oz 4ft is critical — 2 rolls left, 6 jobs queued.', time: '12 min ago', read: false },
  { id: 2, tag: `${ORGS.snap.name} · Production`, color: ORGS.snap.color, text: 'SP123462 · rush job is still unassigned and due today 3 PM.', time: '25 min ago', read: false },
  { id: 4, tag: `${ORGS.school.name} · PO`, color: ORGS.school.color, text: 'PO-2026-0412 · BannerPro Manila. Expected 2 days ago, still not delivered.', time: '1 day ago', read: false },
  { id: 5, tag: `${ORGS.doc.name} · Users`, color: ORGS.doc.color, text: 'Carla Diaz has not accepted her staff invitation (sent 3 days ago).', time: '1 day ago', read: true },
]

export default function App() {
  const [page, setPage] = useState<Page>('overview')
  const [f, setF] = useState<Filter>({ org: 'all', days: 30, metric: 'revenue' })
  const [dark, setDark] = useState(false)
  const [open, setOpen] = useState(false)
  const [notif, setNotif] = useState(false)
  const auth = useAuth()
  const [edits, setEdits] = useState<{ name?: string }>({})
  const me = auth.me ? { ...auth.me, ...edits } : null
  const [alerts, setAlerts] = useState(ALERTS)
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  if (auth.loading) return <Splash>Loading…</Splash>
  if (!auth.session) return <Login />
  if (!me) return <NoAccess error={auth.error} onSignOut={auth.signOut} />
  const myOrg = me.orgKey ?? null // set for org admins; they only see their own business
  const isViewer = me.role === 'Viewer' // sees everything, changes nothing
  const nav = myOrg || isViewer
    ? NAV.map((g) => ({ ...g, items: g.items.filter((it) => ((ORG_IDS as string[]).includes(it.id) ? !myOrg || it.id === myOrg : !['users', 'settings'].includes(it.id))) }))
    : NAV
  const shown = myOrg ? alerts.filter((a) => a.tag.startsWith(ORGS[myOrg].name)) : alerts
  const unread = shown.filter((a) => !a.read).length

  const go = (p: Page) => { setPage(p); setOpen(false); window.scrollTo({ top: 0 }) }

  return (
    <div className="min-h-screen bg-bg text-fg lg:grid lg:grid-cols-[260px_1fr]">
      {open && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-[260px] flex flex-col bg-side text-white transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-6 h-16">
          <div className="flex items-center gap-2.5">
            <Printer size={20} className="text-primary" />
            <p className="font-bold">PrintHub</p>
          </div>
          <button className="lg:hidden text-side-muted" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {nav.map((g) => (
            <div key={g.group}>
              <p className="px-3 mb-1.5 text-xs text-side-muted">{g.group}</p>
              {g.items.map((it) => (
                <button key={it.id} onClick={() => go(it.id)} className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${page === it.id ? 'bg-side-line text-white' : 'text-side-muted hover:bg-side-deep hover:text-white'}`}>
                  {it.icon ?? <span className="size-2.5 mx-[3px] rounded-full" style={{ background: it.dot }} />}
                  <span className="flex-1 text-left truncate">{it.label}</span>
                  {it.badge && <span className="text-xs text-side-muted tabular-nums">{it.badge}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button onClick={() => go('profile')} aria-label="Open my profile" className={`m-3 p-3 rounded-xl flex items-center gap-3 text-left transition-colors ${page === 'profile' ? 'bg-side-line' : 'bg-side-deep hover:bg-side-line'}`}>
          <span className="size-9 rounded-full bg-side-line grid place-items-center text-sm font-bold">{initials(me.name)}</span>
          <div className="min-w-0"><p className="text-sm font-semibold truncate">{me.name}</p><p className="text-xs text-side-muted">{me.role}</p></div>
        </button>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 h-16 flex items-center gap-3 px-4 md:px-6 bg-bg">
          <button className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-soft" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <label className="flex-1 max-w-md flex items-center gap-2 h-10 rounded-lg bg-card px-3 text-sm">
            <Search size={16} className="text-muted shrink-0" />
            <input placeholder="Search orders, customers, SKUs…" className="bg-transparent outline-none flex-1 min-w-0" />
          </label>
          <div className="flex items-center gap-1 ml-auto">
            {isViewer && <span className="mr-2 hidden sm:inline rounded-full bg-soft px-3 py-1 text-xs font-semibold text-muted">View only</span>}
            <button onClick={() => setDark(!dark)} className="p-2.5 rounded-lg hover:bg-card text-muted hover:text-fg" aria-label="Toggle theme">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <div className="relative">
              <button onClick={() => setNotif(!notif)} className="relative p-2.5 rounded-lg hover:bg-card text-muted hover:text-fg" aria-label={`Notifications, ${unread} unread`}><Bell size={18} />{unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-primary" />}</button>
              {notif && (
                <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-card rounded-lg shadow-card text-sm z-30">
                  <div className="flex items-center justify-between px-4 pt-4 pb-2">
                    <p className="font-semibold">Notifications {unread > 0 && <span className="font-normal text-muted">· {unread} new</span>}</p>
                    <button onClick={() => setAlerts(alerts.map((x) => ({ ...x, read: true })))} className="text-xs font-semibold text-primary">Mark all read</button>
                  </div>
                  <div className="max-h-96 overflow-y-auto pb-2">
                    {shown.length === 0 && <p className="text-center text-xs text-muted py-10">You're all caught up.</p>}
                    {shown.map((x) => (
                      <div key={x.id} className="relative px-4 py-3 hover:bg-soft">
                        <p className="text-xs font-medium flex items-center gap-1.5" style={{ color: x.color }}>{!x.read && <span className="size-1.5 rounded-full bg-primary" />}{x.tag}</p>
                        <p className="mt-1 pr-5">{x.text}</p>
                        <p className="text-xs text-muted mt-1">{x.time}</p>
                        <button onClick={() => setAlerts(alerts.filter((y) => y.id !== x.id))} className="absolute top-3 right-3 text-muted hover:text-fg" aria-label="Dismiss"><X size={14} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <ProfileMenu me={me} setMe={(m) => setEdits({ name: m.name })} onSignOut={auth.signOut} onProfile={() => go('profile')} />
          </div>
        </header>
        <main className="p-4 md:p-6 xl:p-8 max-w-[1500px]">
          {page === 'overview' && <Overview f={f} setF={setF} lockOrg={myOrg ?? undefined} name={me.name} readOnly={isViewer} />}
          {(ORG_IDS as string[]).includes(page) && (!myOrg || page === myOrg) && <OrgPage key={page} org={page as OrgId} restricted={!!myOrg} />}
          {page === 'olap' && <Olap lockOrg={myOrg ?? undefined} />}
          {page === 'queue' && <Queue lockOrg={myOrg ?? undefined} />}
          {page === 'inventory' && <Inventory lockOrg={myOrg ?? undefined} readOnly={isViewer} />}
          {page === 'users' && !myOrg && !isViewer && <Users meEmail={me.email} />}
          {page === 'settings' && !myOrg && !isViewer && <Settings />}
          {page === 'profile' && <ProfilePage me={me} onSignOut={auth.signOut} />}
        </main>
      </div>
    </div>
  )
}
