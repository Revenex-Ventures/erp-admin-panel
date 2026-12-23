import { createClient } from '@supabase/supabase-js';
import { ACCOUNT_PATH, looksLikeAuthCallbackUrl } from './lib/accountCallback';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  // Surfaced on the login screen; keeping the client constructible avoids a blank page.
  console.warn('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local and fill it in.');
}

// A one-time invite/recovery link must be consumed by the isolated account-link client, never the
// portal client. If the portal client auto-detected the hash first it would replace the active
// session and route the invited account into the wrong portal.
const browserAuthCallback = typeof window !== 'undefined' && looksLikeAuthCallbackUrl(window.location.search, window.location.hash);
const onAccountRoute = typeof window !== 'undefined' && window.location.pathname === ACCOUNT_PATH;

export const supabase = createClient(url ?? 'https://missing.supabase.co', key ?? 'missing-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: typeof window === 'undefined' || (!browserAuthCallback && !onAccountRoute),
  },
});

export const envConfigured = Boolean(url && key);

/** Email links get an ephemeral Auth client that cannot replace the active portal session. */
export function createAccountLinkClient() {
  return createClient(url ?? 'https://missing.supabase.co', key ?? 'missing-key', {
    auth: {
      storageKey: 'revenex-account-link',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
