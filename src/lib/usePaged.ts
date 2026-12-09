import { useEffect, useState } from 'react';
import { useAsync } from '../components/ui';
import type { Page } from '../api';

// Server-side paging with a debounced search box. The caller supplies the query
// and a stable list of dependencies (for example the school and session).
// Changing the search text or a filter returns to the first page.
export function usePaged<T>(
  load: (page: number, search: string) => Promise<Page<T>>,
  deps: unknown[],
  pageSize = 25,
) {
  const [page, setPage] = useState(0);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => { setSearch(input); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [input]);
  const result = useAsync(() => load(page, search), [page, search, ...deps]);
  return {
    ...result,
    rows: result.data?.rows ?? [],
    total: result.data?.total ?? 0,
    page, setPage, pageSize,
    input, setInput,
    resetPage: () => setPage(0),
  };
}
