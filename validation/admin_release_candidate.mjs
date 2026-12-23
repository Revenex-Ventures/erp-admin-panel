// Local release evidence only. Does not deploy, push, print or reuse credentials.
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseEnv } from 'node:util';
import { join } from 'node:path';
const files = [];
async function scan(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await scan(path);
    else files.push({ path, content: await readFile(path) });
  }
}
await scan('dist');
const env = { ...parseEnv(await readFile('.env.local', 'utf8')), ...parseEnv(await readFile('.env.showcase.local', 'utf8')) };
const privateNames = ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'RESEND_API_KEY', 'GOOGLE_WEB_CLIENT_SECRET', 'OPENAI_API_KEY', 'SENTRY_AUTH_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'SHOWCASE_DB_URL'];
const detected = [];
for (const name of privateNames) {
  const value = env[name];
  if (typeof value === 'string' && value.length > 12 && files.some(file => file.content.includes(Buffer.from(value)))) detected.push(name);
}
assert.equal(detected.length, 0, 'Private configuration found in the built client');
const hashes = files.map(file => ({ path: file.path.replaceAll('\\', '/'), bytes: file.content.length, sha256: createHash('sha256').update(file.content).digest('hex') }));
const config = JSON.parse(await readFile('vercel.json', 'utf8'));
const result = { observed_at: new Date().toISOString(), deployment: 'NOT DEPLOYED; separate Vercel production approval required', private_configuration_scan: 'PASS', files: hashes, routing: config };
const path = `test-results/admin-release-candidate-${Date.now()}.json`;
await writeFile(path, JSON.stringify(result, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ prepared: true, deployed: false, private_configuration_scan: 'PASS', assets: files.length, evidence: path }));
