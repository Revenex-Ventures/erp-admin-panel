// Compare downloaded deployed source with the exact reviewed release package.
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const before = '.local/remote-functions-before-20261214/supabase/functions';
const after = '.local/remote-functions-after-20261214/supabase/functions';
const release = '.local/edge-release-20261214-owner/supabase/functions';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rows = [];
for (const name of ['admin-accounts', 'login-id', 'auth-email', 'payment-refunds', 'push-dispatch', 'inspect-document', 'razorpay-payments', '_shared']) {
  for (const file of (await readdir(`${release}/${name}`)).filter(file => /\.(mjs|ts)$/.test(file))) {
    const expected = digest(await readFile(`${release}/${name}/${file}`));
    const actual = digest(await readFile(`${after}/${name}/${file}`));
    rows.push({ function: name, file, sha256: actual, matching: expected === actual });
  }
}
for (const file of ['index.ts', 'core.mjs', 'prompt.md']) {
  const expected = digest(await readFile(`${before}/revenex-ai/${file}`));
  const actual = digest(await readFile(`${after}/revenex-ai/${file}`));
  rows.push({ function: 'revenex-ai', file, sha256: actual, matching: expected === actual, preserved_remote_extension: true });
}
const success = rows.every(row => row.matching);
const evidence = `test-results/showcase-edge-source-verified-${Date.now()}.json`;
await writeFile(evidence, JSON.stringify({ observed_at: new Date().toISOString(), success, rows }, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ success, files: rows.length, evidence }));
assert(success, 'A deployed source file differs from the reviewed release or preserved AI extension.');
