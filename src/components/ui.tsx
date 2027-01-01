import React from 'react';
import { onLiveChange } from '../lib/live';

export function Card({ title, hint, children, actions }: {
  title?: string; hint?: string; children: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <div className="card">
      {(title || actions) && (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <div>
            {title && <h2>{title}</h2>}
            {hint && <div className="hint">{hint}</div>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

export function Stat({ k, v, s }: { k: string; v: React.ReactNode; s?: string }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

export function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'neutral'; children: React.ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function statusTone(status: string): 'ok' | 'warn' | 'bad' | 'neutral' {
  switch (status) {
    case 'PAID': case 'APPROVED': case 'PRESENT': case 'ACTIVE': return 'ok';
    case 'PARTIAL': case 'PENDING': case 'LATE': case 'LEAVE': return 'warn';
    case 'REJECTED': case 'ABSENT': case 'OVERDUE': case 'INACTIVE': return 'bad';
    default: return 'neutral';
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Dialog semantics: role, accessible name, Escape to close, focus moved in on open,
// Tab kept inside, focus returned to the opener on close. Stacked dialogs are fine:
// only the topmost one handles Escape.
export function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  const titleId = React.useId();
  const box = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = box.current;
    const first = node?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? node)?.focus();
    function onKey(e: KeyboardEvent) {
      if (!node) return;
      const all = Array.from(document.querySelectorAll('[role="dialog"]'));
      if (all[all.length - 1] !== node) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) { e.preventDefault(); return; }
      const firstItem = items[0], lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) { e.preventDefault(); lastItem.focus(); }
      else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); firstItem.focus(); }
    }
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        style={wide ? { maxWidth: 720 } : undefined} onClick={(e) => e.stopPropagation()}>
        <h3 id={titleId}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

// Ties the label to its control when the field wraps exactly one input, select or textarea.
export function Field({ label, children, inline }: { label: string; children: React.ReactNode; inline?: boolean }) {
  const generated = React.useId();
  const only = React.Children.count(children) === 1 && React.isValidElement(children) ? children : null;
  const isControl = !!only && typeof only.type === 'string' && ['input', 'select', 'textarea'].includes(only.type);
  const ownId = isControl ? (only!.props as { id?: string }).id : undefined;
  const id = ownId ?? generated;
  const control = isControl && !ownId ? React.cloneElement(only as React.ReactElement<{ id?: string }>, { id }) : children;
  return (
    <div className={inline ? 'field inline' : 'field'}>
      <label htmlFor={isControl ? id : undefined}>{label}</label>
      {control}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="error-box">{message}</div>;
}

export function Spinner() {
  return <div className="spinner">Loading…</div>;
}

export function rupees(paise: number | undefined | null): string {
  const n = (paise ?? 0) / 100;
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function todayLabel(): string {
  // Matches the app's "dd MMM yyyy" display style.
  return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Only the most recent request may write its result, so a slow earlier response
// (an old page or an old search) can never overwrite a newer one.
export function useAsync<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const latest = React.useRef(0);
  const foreground = React.useRef(false);
  const pendingRefresh = React.useRef<(() => void) | null>(null);
  const reload = React.useCallback(() => {
    const mine = ++latest.current;
    foreground.current = true;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => { if (mine === latest.current) setData(d); })
      .catch((e: Error) => { if (mine === latest.current) setError(e.message); })
      .finally(() => { if (mine === latest.current) { foreground.current = false; setLoading(false); pendingRefresh.current?.(); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  React.useEffect(reload, [reload]);
  // Quiet refetch when school data changes elsewhere (Realtime or window focus).
  // No loading flag, so open forms and dialogs are not unmounted; a failed quiet
  // refetch keeps the data already on screen.
  const fnRef = React.useRef(fn);
  React.useEffect(() => { fnRef.current = fn; });
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (foreground.current) {
          pendingRefresh.current = schedule;
          return;
        }
        pendingRefresh.current = null;
        const mine = ++latest.current;
        fnRef.current().then((d) => { if (mine === latest.current) { setData(d); setError(null); } }).catch(() => {});
      }, 300);
    };
    const off = onLiveChange(schedule);
    return () => { off(); clearTimeout(timer); pendingRefresh.current = null; };
  }, []);
  return { data, error, loading, reload };
}

// Previous / Next with a "Showing a-b of n" line. Pages are zero based.
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  return (
    <div className="toolbar" style={{ marginTop: 8 }} role="navigation" aria-label="Pagination">
      <span className="muted">Showing {from}-{to} of {total}</span>
      <div className="spacer" />
      <button className="btn small" disabled={page <= 0} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="muted">Page {Math.min(page + 1, pages)} of {pages}</span>
      <button className="btn small" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
