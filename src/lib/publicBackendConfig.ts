/** Build-time boundary: a browser bundle must never receive a server credential. */
export function assertPublicBackendConfig(url?: string, key?: string): void {
  let local = false;
  if (url) {
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new Error('Configure a valid public Supabase URL.'); }
    local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    if (parsed.username || parsed.password || parsed.search || parsed.hash ||
      !(parsed.protocol === 'https:' || (parsed.protocol === 'http:' && local))) {
      throw new Error('Supabase URL must use HTTPS (or a loopback mock) without credentials, query parameters or fragments.');
    }
  }
  if (!key) return; // Preserve no-backend builds and their existing login configuration message.
  const value = key.trim();
  if (value !== key || /\s/.test(value)) throw new Error('Public Supabase keys must not contain whitespace.');
  if (/^(sb_secret_|sk-|re_)/.test(value)) throw new Error('Only a public Supabase key may be included in the browser build.');
  let role: unknown;
  if (value.split('.').length === 3) {
    try { role = JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch { /* Reject below unless this is a loopback mock. */ }
    if (role !== 'anon') throw new Error('Only an anon legacy JWT may be included in the browser build.');
  }
  if ((value.startsWith('sb_publishable_') && value.length > 20) || role === 'anon' || local) return;
  throw new Error('Configure the public Supabase publishable key for this browser build.');
}
