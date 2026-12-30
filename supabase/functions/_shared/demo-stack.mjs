// Server-side opt-in used only with the synthetic local Supabase stack.
// A separate database marker and actor check are still mandatory.
export function localDemoConfigured(env) {
  return env.REVENEX_DEMO_STACK === 'true' &&
    ['http://127.0.0.1:54321', 'http://kong:8000'].includes((env.SUPABASE_URL ?? '').replace(/\/$/, ''));
}
