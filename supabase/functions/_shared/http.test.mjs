import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, fetchJson } from './http.mjs';

test('UTF8 request limit counts bytes rather than characters', async () => {
 await assert.rejects(readText(new Response('é'.repeat(10)).body, 19), (error) => error.status === 413);
 assert.equal(await readText(new Response('é'.repeat(10)).body, 20), 'é'.repeat(10));
});
test('a stalled body expires even when cancellation never completes', async () => {
 const stream = new ReadableStream({ pull() {}, cancel() { return new Promise(() => {}); } });
 await assert.rejects(readText(stream, 512, 15), (error) => error.status === 408);
});
test('upstream header timeout aborts the actual transport', async () => {
 let signal;
 await assert.rejects(fetchJson('https://unit.test', {}, { timeoutMs: 15, fetcher: async (_url, options) => {
  signal = options.signal; return new Promise(() => {});
 } }), /unavailable/);
 assert.equal(signal.aborted, true);
});
test('response limits and malformed success responses fail closed', async () => {
 for (const content of ['x'.repeat(100), '{malformed']) {
  await assert.rejects(fetchJson('https://unit.test', {}, { maxBytes: 20, fetcher: async () => new Response(content) }), /unavailable/);
 }
});
