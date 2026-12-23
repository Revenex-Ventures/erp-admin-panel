// Shared transport limits for canonical Edge Functions. Error messages contain no
// upstream body, URL, token or provider credentials.
export class HttpLimitError extends Error {
 constructor(status) { super('Request could not be read within the permitted limits.'); this.status = status; }
}

export async function readText(stream, maxBytes, timeoutMs = 10000) {
 if (!stream) return '';
 const reader = stream.getReader();
 const chunks = [];
 let size = 0, timer;
 const deadline = new Promise((_, reject) => {
  timer = setTimeout(() => reject(new HttpLimitError(408)), timeoutMs);
 });
 try {
  while (true) {
   const { done, value } = await Promise.race([reader.read(), deadline]);
   if (done) break;
   size += value.byteLength;
   if (size > maxBytes || chunks.length >= 16384) throw new HttpLimitError(413);
   chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
 } catch (error) {
  reader.cancel().catch(() => {});
  throw error;
 } finally { clearTimeout(timer); reader.releaseLock(); }
}

export async function fetchJson(url, options = {}, { fetcher = fetch, timeoutMs = 15000, maxBytes = 1024 * 1024 } = {}) {
 const controller = new AbortController();
 let timer;
 const deadline = new Promise((_, reject) => {
  timer = setTimeout(() => { controller.abort(); reject(new Error('Upstream service unavailable')); }, timeoutMs);
 });
 const work = async () => {
  const response = await fetcher(url, { ...options, signal: controller.signal });
  const text = await readText(response.body, maxBytes, timeoutMs);
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { if (response.ok) throw new Error('Invalid upstream response'); }
  return { response, data };
 };
 try { return await Promise.race([work(), deadline]); }
 catch { controller.abort(); throw new Error('Upstream service unavailable'); }
 finally { clearTimeout(timer); }
}
