/** Read bounded report pages; never return silently truncated totals. */
export async function reportRows<T>(fetchPage: (offset: number, limit: number) => Promise<{ data: T[] | null; count: number | null; error: unknown }>, maxRows = 50000): Promise<T[]> {
  const rows: T[] = [];
  let expected: number | undefined;
  for (;;) {
    const { data, count, error } = await fetchPage(rows.length, 500);
    if (error) throw error;
    if (count === null || !Number.isSafeInteger(count) || count < 0) throw new Error('Report row count is unavailable. Please retry.');
    if (count > maxRows) throw new Error('This report exceeds the supported row limit. A filtered server report is required.');
    if (expected !== undefined && count !== expected) throw new Error('Report data changed while loading. Please retry.');
    expected = count;
    const page = data ?? [];
    if (rows.length + page.length > count) throw new Error('Report page does not match its row count. Please retry.');
    rows.push(...page);
    if (rows.length === count) return rows;
    if (!page.length) throw new Error('Report data is incomplete. Please retry.');
  }
}
