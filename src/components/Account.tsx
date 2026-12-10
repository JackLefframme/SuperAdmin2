import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Loader2, Lock, LogOut, Mail, Printer, Settings, User, X } from 'lucide-react'
import { ORGS, ORG_IDS } from '../data'
import { btnGhost, btnPrimary } from './ui'

export type Me = { name: string; email: string; role: string }

export const DEMO: Me[] = [
  { name: 'Ramon Aquino', email: 'ramon@printhub.ph', role: 'Super Admin' },
  { name: 'Teresita Lim', email: 'teresita@printhub.ph', role: 'Super Admin' },
  { name: 'Ana Cruz', email: 'ana.cruz@snapprint.ph', role: 'Staff' },
]

export const initials = (n: string) => n.split(' ').map((p) => p[0]).slice(0, 2).join('')

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-card rounded-lg shadow-card">
        <div className="flex items-center justify-between px-6 pt-5">
          <h3 className="font-serif font-bold text-lg">{title}</h3>
          <button onClick={onClose} className="text-muted hover:text-fg" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 pb-5">{footer}</div>}
      </div>
    </div>
  )
}

export function ProfileMenu({ me, setMe, onSignOut }: { me: Me; setMe: (m: Me) => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const [modal, setModal] = useState<'profile' | 'account' | null>(null)
  const pick = (m: typeof modal) => { setModal(m); setOpen(false) }
  return (
    <div className="relative hidden sm:block ml-1">
      <button onClick={() => setOpen(!open)} className={`flex items-center gap-2 rounded-full p-0.5 pr-2 ${open ? 'bg-card' : 'hover:bg-card'}`}>
        <span className="size-8 rounded-full bg-primary text-white grid place-items-center text-xs font-bold">{initials(me.name)}</span>
        <div className="leading-tight hidden xl:block text-left"><p className="text-sm font-semibold">{me.name.split(' ')[0]} {me.name.split(' ')[1]?.[0]}.</p><p className="text-xs text-muted">{me.role}</p></div>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-52 bg-card rounded-lg shadow-card py-1 text-sm z-30">
          <button onClick={() => pick('profile')} className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-soft"><User size={15} /> My Profile</button>
          <button onClick={() => pick('account')} className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-soft"><Settings size={15} /> Account Settings</button>
          <button onClick={() => { setOpen(false); onSignOut() }} className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-soft text-rose-600"><LogOut size={15} /> Sign Out</button>
        </div>
      )}
      {modal === 'profile' && (
        <Modal title="My Profile" onClose={() => setModal(null)} footer={<button onClick={() => setModal(null)} className={btnGhost}>Close</button>}>
          <div className="flex items-center gap-4 mb-5">
            <span className="size-14 rounded-full bg-primary text-white grid place-items-center text-lg font-bold">{initials(me.name)}</span>
            <div><p className="font-semibold text-lg">{me.name}</p><p className="text-sm text-muted">{me.email}</p></div>
          </div>
          <dl className="text-sm space-y-3">
            {[['Role', me.role], ['Organization', 'PrintHub Solutions — All orgs'], ['Last sign-in', '4 Oct 2026, 8:02 AM']].map(([k, v]) => (
              <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
          <button onClick={() => setModal('account')} className={`${btnGhost} mt-4 !text-xs`}>Edit in Account Settings</button>
        </Modal>
      )}
      {modal === 'account' && (
        <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setMe({ ...me, name: String(f.get('name')), email: String(f.get('email')) }); setModal(null) }}>
          <Modal title="Account Settings" onClose={() => setModal(null)} footer={<><button type="button" onClick={() => setModal(null)} className={btnGhost}>Cancel</button><button type="submit" className={btnPrimary}><Check size={15} /> Save Changes</button></>}>
            <AccountFields me={me} />
          </Modal>
        </form>
      )}
    </div>
  )
}

function AccountFields({ me }: { me: Me }) {
  const input = 'w-full h-10 rounded-lg bg-soft px-3 text-sm mb-4 outline-none focus:ring-2 focus:ring-primary'
  return (
    <>
      <label className="block text-xs font-semibold mb-1.5">Display Name</label>
      <input name="name" defaultValue={me.name} className={input} />
      <label className="block text-xs font-semibold mb-1.5">Email</label>
      <input name="email" type="email" defaultValue={me.email} className={input} />
      <label className="block text-xs font-semibold mb-1.5">Role</label>
      <div className="h-10 rounded-lg bg-soft px-3 grid items-center text-sm text-muted">{me.role}</div>
    </>
  )
}

const LOGIN_PHOTO = 'https://images.unsplash.com/photo-1758183961426-88d64eb5f787?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1400'

export function Login({ onSignIn }: { onSignIn: (m: Me) => void }) {
  const [email, setEmail] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const m = DEMO.find((d) => d.email === email.trim().toLowerCase())
    if (!m) return setErr('No account found for that email. Pick a demo account below.')
    setBusy(true)
    setTimeout(() => onSignIn(m), 450)
  }
  const field = 'flex items-center gap-2.5 h-12 rounded-lg bg-card px-3.5 shadow-card focus-within:ring-2 focus-within:ring-fg'
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-bg text-fg">
      <aside className="hidden lg:flex flex-col bg-side text-white">
        <div className="flex items-center gap-2.5 px-12 pt-12">
          <Printer size={20} className="text-primary" />
          <span className="font-semibold">PrintHub Solutions</span>
        </div>
        <h1 className="font-serif text-5xl font-bold leading-[1.1] px-12 pt-16 pb-12 max-w-xl">Every press, every shop, one view</h1>
        <div className="relative flex-1 min-h-0">
          <img src={LOGIN_PHOTO} alt="Ink rollers on an industrial printing press" className="absolute inset-0 size-full object-cover grayscale" />
        </div>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm px-12 py-10">
          {ORG_IDS.map((o) => (
            <li key={o} className="flex items-center gap-2.5">
              <span className="size-2 rounded-full" style={{ background: ORGS[o].color }} />
              <span className="text-side-muted">{ORGS[o].name}</span>
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center gap-2.5 lg:hidden">
          <Printer size={18} className="text-primary" />
          <span className="font-semibold">PrintHub Solutions</span>
        </div>

        <form onSubmit={submit} className="w-full max-w-[400px] m-auto py-10">
          <h2 className="font-serif text-4xl font-bold">Sign in</h2>
          <p className="text-sm text-muted mt-2 mb-8">Welcome back</p>

          <label htmlFor="login-email" className="block text-xs font-semibold mb-2">Email</label>
          <div className={`${field} ${err ? 'ring-2 ring-primary' : ''}`}>
            <Mail size={16} className="text-muted shrink-0" />
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr('') }} placeholder="you@printhub.ph" className="flex-1 min-w-0 bg-transparent text-sm outline-none" />
          </div>
          {err && <p role="alert" className="text-xs text-primary mt-2">{err}</p>}

          <div className="flex items-center justify-between mt-5 mb-2">
            <label htmlFor="login-pass" className="text-xs font-semibold">Password</label>
            <a href="#" className="text-xs text-muted hover:text-primary">Forgot password?</a>
          </div>
          <div className={field}>
            <Lock size={16} className="text-muted shrink-0" />
            <input id="login-pass" type={show ? 'text' : 'password'} autoComplete="current-password" defaultValue="printhub2026" className="flex-1 min-w-0 bg-transparent text-sm outline-none" />
            <button type="button" onClick={() => setShow(!show)} className="text-muted hover:text-fg" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </div>

          <label className="mt-5 flex items-center gap-2.5 text-sm text-muted select-none cursor-pointer">
            <input type="checkbox" defaultChecked className="size-4 accent-[var(--primary)]" /> Keep me signed in
          </label>

          <button disabled={busy} className="mt-7 w-full h-12 rounded-lg bg-fg text-bg font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors hover:bg-primary hover:text-white disabled:opacity-70">
            {busy ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : <>Sign in <ArrowRight size={16} /></>}
          </button>

          <div className="mt-10">
            <p className="text-sm font-medium mb-3">Demo accounts</p>
            <div className="grid gap-2">
              {DEMO.map((d) => {
                const on = email === d.email
                return (
                  <button key={d.email} type="button" onClick={() => { setEmail(d.email); setErr('') }}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${on ? 'bg-card shadow-card' : 'hover:bg-card'}`}>
                    <span className={`grid place-items-center size-8 rounded-full text-xs font-bold ${d.role === 'Staff' ? 'bg-soft text-fg' : 'bg-primary text-white'}`}>{initials(d.name)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium truncate">{d.name}</span>
                      <span className="block text-xs text-muted truncate">{d.email}</span>
                    </span>
                    <span className="text-xs text-muted">{d.role}</span>
                    {on && <Check size={15} className="text-primary" />}
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-muted mt-3">Any password works</p>
          </div>
        </form>
      </main>
    </div>
  )
}
