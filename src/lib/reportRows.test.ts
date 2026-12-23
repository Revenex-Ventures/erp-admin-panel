import { expect, it, vi } from 'vitest';
import { reportRows } from './reportRows';
it('continues when the server applies a smaller page cap', async () => {
  const source = [1, 2, 3, 4, 5];
  const fetch = vi.fn(async (offset: number) => ({ data: source.slice(offset, offset + 2), count: 5, error: null }));
  expect(await reportRows(fetch)).toEqual(source);
  expect(fetch.mock.calls.map(c => c[0])).toEqual([0, 2, 4]);
});
it('returns an empty report without a second request', async () => {
  const fetch = vi.fn(async () => ({ data: [], count: 0, error: null }));
  expect(await reportRows(fetch)).toEqual([]); expect(fetch).toHaveBeenCalledTimes(1);
});
it('rejects missing counts and truncated pages', async () => {
  await expect(reportRows(async () => ({ data: [], count: null, error: null }))).rejects.toThrow('count');
  await expect(reportRows(async () => ({ data: [], count: 2, error: null }))).rejects.toThrow('incomplete');
});
it('rejects concurrent count changes instead of emitting partial totals', async () => {
  let call = 0;
  await expect(reportRows(async () => ({ data: [1], count: ++call === 1 ? 3 : 4, error: null }))).rejects.toThrow('changed');
});
it('propagates permission errors and rejects oversized reports', async () => {
  await expect(reportRows(async () => ({ data: null, count: null, error: new Error('denied') }))).rejects.toThrow('denied');
  await expect(reportRows(async () => ({ data: [], count: 50001, error: null }))).rejects.toThrow('row limit');
});
