import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  // Surfaced on the login screen; keeping the client constructible avoids a blank page.
  console.warn('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local and fill it in.');
}

export const supabase = createClient(url ?? 'https://missing.supabase.co', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const envConfigured = Boolean(url && key);
