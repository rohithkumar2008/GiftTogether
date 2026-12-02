import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Keep the public site usable if a deployment is built before Vercel applies its variables.
// Database actions then return a visible error instead of a blank white screen.
export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  key || 'placeholder-anon-key',
)
export const hasSupabaseConfig = Boolean(url && key)
