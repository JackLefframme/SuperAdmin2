import { createClient } from '@supabase/supabase-js'

// Your main database (login, roles, and any business that has no key below)
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

// One optional Supabase project per organization, filled in .env.
// A business with both a URL and a key is read from its own project.
const make = (url?: string, key?: string) =>
  url && key ? createClient(url, key, { auth: { persistSession: false } }) : null

export const orgClients = {
  snap: make(import.meta.env.VITE_SNAP_URL, import.meta.env.VITE_SNAP_KEY),
  school: make(import.meta.env.VITE_SCHOOL_URL, import.meta.env.VITE_SCHOOL_KEY),
  sticker: make(import.meta.env.VITE_STICKER_URL, import.meta.env.VITE_STICKER_KEY),
  doc: make(import.meta.env.VITE_DOC_URL, import.meta.env.VITE_DOC_KEY),
}
