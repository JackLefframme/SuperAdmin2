import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { ORGS, ORG_IDS } from './data'
import { btnPrimary } from './components/ui'
import type { Me } from './components/Account'

type Profile = {
  id: string
  full_name: string | null
  role: 'super_admin' | 'org_admin' | 'viewer'
  organization_id: string | null
  org_name: string | null
}

// Tracks the Supabase session and loads the signed-in person's role from the `profiles` table.
export function useAuth() {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileReady, setProfileReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const uid = session?.user.id ?? null

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let off = false
    if (!uid) { setProfile(null); setProfileReady(false); setError(null); return }
    setProfileReady(false)
    ;(async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id,full_name,role,organization_id')
        .eq('id', uid)
        .maybeSingle()
      let orgName: string | null = null
      if (data?.organization_id) {
        const r = await supabase.from('organizations').select('name').eq('id', data.organization_id).maybeSingle()
        orgName = r.data?.name ?? null
      }
      if (off) return
      setProfile(data ? ({ ...(data as any), org_name: orgName } as Profile) : null)
      setError(error?.message ?? null)
      setProfileReady(true)
    })()
    return () => { off = true }
  }, [uid])

  // Which of the four businesses this account belongs to (org admins only)
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
  const orgKey = profile?.org_name ? ORG_IDS.find((o) => [ORGS[o].name, ...(o === 'snap' ? ['SnapPrintPH', 'Campus Print'] : [])].some((n) => norm(n) === norm(profile.org_name!))) : undefined
  const unlinked = !!profile && profile.role === 'org_admin' && !orgKey

  const me: Me | null =
    session && profile && !unlinked
      ? {
          name: profile.full_name ?? session.user.email ?? 'User',
          email: session.user.email ?? '',
          role: profile.role === 'super_admin' ? 'Super Admin' : profile.role === 'viewer' ? 'Viewer' : 'Org Admin',
          org: profile.role !== 'org_admin' ? 'All organizations' : profile.org_name ?? undefined,
          orgKey: profile.role === 'org_admin' ? orgKey : undefined,
          last: session.user.last_sign_in_at ? new Date(session.user.last_sign_in_at).toLocaleString() : undefined,
        }
      : null

  return {
    loading: !sessionReady || (!!session && !profileReady),
    session,
    me,
    error: unlinked ? 'This account is not linked to one of the four businesses. Ask the super admin to fix it.' : error,
    signOut: async () => { await supabase.auth.signOut() },
  }
}

export function Splash({ children }: { children: ReactNode }) {
  return <div className="min-h-screen grid place-items-center bg-bg text-fg text-sm text-muted">{children}</div>
}

// Shown when someone signed in but the super admin has not given the account a role yet.
export function NoAccess({ error, onSignOut }: { error: string | null; onSignOut: () => void }) {
  return (
    <div className="min-h-screen grid place-items-center bg-bg text-fg p-4">
      <div className="w-full max-w-sm bg-card rounded-lg shadow-card p-6">
        <h1 className="font-serif text-2xl font-bold">No access yet</h1>
        <p className="text-sm text-muted mt-2 mb-5">This account has no role. Ask the super admin to set it up, then sign in again.</p>
        {error && <p className="text-xs text-primary mb-4">Details: {error}</p>}
        <button onClick={onSignOut} className={`${btnPrimary} w-full justify-center`}>Log out</button>
      </div>
    </div>
  )
}

// Kept only so an old import in main.tsx does not break. It does nothing now.
export function AuthGate({ children }: { children: ReactNode }) {
  return <>{children}</>
}
