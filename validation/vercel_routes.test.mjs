import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const fromRoot = (path) => new URL(`../${path}`, import.meta.url);
const config = JSON.parse(await readFile(fromRoot('vercel.json'), 'utf8'));
const dist = `${config.outputDirectory}/`;
const shell = await readFile(fromRoot(`${dist}index.html`), 'utf8');
const { source, destination } = config.rewrites[0];
const rewrite = new RegExp(`^${source}$`);

test('declared app routes and compatibility deep links match the production rewrite', async () => {
  const app = await readFile(fromRoot('src/App.tsx'), 'utf8');
  const routes = new Set(Array.from(app.matchAll(/<Route path="([^"*]+)"/g), ([, path]) => (
    path === 'receipts' ? '/receipts' : `/${path.replace(/^\//, '')}`
  )));
  routes.add('/accountant/receipts');
  routes.add('/');
  for (const path of routes) {
    assert.match(new URL(path, 'https://example.test').pathname, rewrite, path);
  }
  assert.match(new URL('/auth/callback?code=test-code', 'https://example.test').pathname, rewrite);
  assert.match(new URL('/auth/account#type=recovery&token_hash=synthetic', 'https://example.test').pathname, rewrite);
  // Smoke includes paths React Router redirects for compatibility and unknown URLs.
  for (const path of ['/students', '/staff', '/admin', '/auth/reset-password']) assert.match(path, rewrite);
  assert.equal(destination, '/index.html');
  assert.match(shell, /id="root"/);
  console.log(`${routes.size} declared paths plus four fallback paths checked.`);
});

test('built assets, service worker and missing assets keep their regular file handling', async () => {
  const assets = await readdir(fromRoot(`${dist}assets`));
  assert(assets.some(name => name.endsWith('.js')));
  assert(assets.some(name => name.endsWith('.css')));
  for (const path of ['/api/health', '/api/webhook', '/index.html', '/favicon.svg', '/firebase-messaging-sw.js', '/assets/missing.js', ...assets.map(name => `/assets/${name}`)]) {
    assert.doesNotMatch(path, rewrite);
  }
  const hasSw = (await readdir(fromRoot(dist))).includes('firebase-messaging-sw.js');
  if (hasSw) assert((await readFile(fromRoot(`${dist}firebase-messaging-sw.js`))).length > 0);
});
