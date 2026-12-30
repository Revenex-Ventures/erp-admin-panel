import { supabase } from '../supabase';

// This is an endpoint identity check, not an authorization switch. The server
// must independently confirm the signed-in synthetic account and demo policy.
export const isolatedDemoEndpoint = import.meta.env.VITE_SUPABASE_URL === 'http://127.0.0.1:54321';

export async function confirmedDemoBackend(): Promise<boolean> {
  if (!isolatedDemoEndpoint) return false;
  const { data, error } = await supabase.rpc('revenex_demo_mode');
  return !error && data === true;
}
