// Live sync: one app-wide signal that "school data changed somewhere".
// Sources: Supabase Realtime postgres_changes (api.startLiveSync) and the window
// regaining focus (covers edits made in the Android app or the Supabase dashboard
// when Realtime is unavailable). useAsync listens and refetches quietly.
type Listener = (table: string | null) => void;
const listeners = new Set<Listener>();

export function onLiveChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function emitLiveChange(table: string | null = null) {
  for (const fn of [...listeners]) fn(table);
}
