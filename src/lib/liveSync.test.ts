import { afterEach, expect, it, vi } from 'vitest';
const socket = vi.hoisted(() => ({
  on: vi.fn(), subscribe: vi.fn(), removeChannel: vi.fn(),
}));
vi.mock('../supabase', () => ({ supabase: { channel: () => socket, removeChannel: socket.removeChannel } }));

import { startLiveSync } from '../api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('uses school-filtered authorized event hints and stops reconciliation on logout', () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const emit = vi.fn();
  const stop = startLiveSync({ schoolId: 'synthetic-school', sessionId: 'synthetic-year' }, emit);
  const filters = socket.on.mock.calls.map(([kind, options]) => ({ kind, ...options }));
  expect(filters.length).toBeGreaterThan(0);
  expect([...new Set(filters.map(item => item.event))].sort()).toEqual(['INSERT', 'UPDATE']);
  expect(new Set(filters.map(item => item.filter))).toEqual(new Set(['school_id=eq.synthetic-school']));
  expect(filters.map(item => item.table)).toContain('transport_allocations');
  socket.on.mock.calls[0][2]();
  socket.on.mock.calls[1][2]();
  vi.advanceTimersByTime(150);
  expect(emit).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30_000);
  expect(emit).toHaveBeenCalledTimes(2);
  expect(filters.map(item => item.table)).toContain('assignment_submissions');
  window.dispatchEvent(new Event('online'));
  vi.advanceTimersByTime(150);
  expect(emit).toHaveBeenCalledTimes(3);
  stop();
  expect(socket.removeChannel).toHaveBeenCalledWith(socket);
  window.dispatchEvent(new Event('online'));
  socket.on.mock.calls[0][2]();
  vi.advanceTimersByTime(30_000);
  expect(emit).toHaveBeenCalledTimes(3);
});
