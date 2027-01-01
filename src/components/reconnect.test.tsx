import { expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { emitLiveChange } from '../lib/live';
import { useAsync } from './ui';

it('reconciles a signal received during a failed initial read and preserves data on a failed background read', async () => {
  vi.useFakeTimers();
  try {
    let reject!: (e: Error) => void;
    const read = vi.fn<() => Promise<string>>()
      .mockImplementationOnce(() => new Promise<string>((_, fail) => { reject = fail; }))
      .mockResolvedValueOnce('Monday')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('Tuesday');
    const { result, unmount } = renderHook(() => useAsync(read, []));
    const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(350); });
    emitLiveChange();
    await tick();
    await act(async () => reject(new Error('offline')));
    await tick();
    expect(result.current.data).toBe('Monday');
    expect(result.current.error).toBeNull();
    emitLiveChange();
    await tick();
    expect(result.current.data).toBe('Monday');
    emitLiveChange();
    await tick();
    expect(result.current.data).toBe('Tuesday');
    unmount();
  } finally { vi.useRealTimers(); }
});
