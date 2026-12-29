import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const config = parseEnv(await readFile('.local/revenex-acceptance-local.env', 'utf8'));
const passwords = JSON.parse(await readFile('.local/revenex-acceptance-accounts.json', 'utf8'));
const origin = 'http://127.0.0.1:54321';
const inbox = 'http://127.0.0.1:54324';
assert.equal(new URL(config.API_URL).origin, origin);
const key = config.PUBLISHABLE_KEY ?? config.ANON_KEY;
assert(key, 'Local public key missing');
const clients = new Map();
const emailFor = (role) => `${role.toLowerCase()}@revenex.test`;
const newClient = () => createClient(origin, key, { auth: { persistSession: false, autoRefreshToken: false } });

let failures = 0;
async function check(name, run) {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch {
    failures++;
    // Some client failures contain authorization material. Retain only the failing step.
    console.log(`FAIL ${name}`);
  }
}

for (const role of ['PRINCIPAL', 'TEACHER', 'STUDENT', 'PARENT', 'ADMIN', 'ACCOUNTANT']) {
  await check(`${role} password sign-in, school and role read-back`, async () => {
    const client = newClient();
    const email = emailFor(role);
    const { data, error } = await client.auth.signInWithPassword({ email, password: passwords[email] });
    assert(!error && data.session);
    const { data: profile, error: profileError } = await client.from('profiles')
      .select('role,school_id,session_id').eq('id', data.user.id).single();
    assert(!profileError);
    assert.deepEqual(profile, { role, school_id: 'revenex_acceptance', session_id: 'revenex_acceptance_2026' });
    clients.set(role, client);
  });
}

await check('Student and Parent read the same student record through RLS', async () => {
  for (const role of ['STUDENT', 'PARENT']) {
    const { data, error } = await clients.get(role).from('students').select('id');
    assert(!error);
    assert.deepEqual(data, [{ id: 'acceptance_student' }]);
  }
});

await check('School Code and Student Login ID open a real Auth session', async () => {
  const { data, error } = await newClient().functions.invoke('login-id', {
    body: { school_code: 'RVXTEST', login_id: 'RVX-STUDENT', password: passwords[emailFor('STUDENT')] },
  });
  assert(!error && data?.access_token && data?.refresh_token);
  const { data: profile, error: profileError } = await newClient().auth.getUser(data.access_token);
  assert(!profileError);
  assert.equal(profile.user.email, emailFor('STUDENT'));
});

async function received(email, subject) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(`${inbox}/api/v1/messages?limit=50`, { signal: AbortSignal.timeout(5000) });
    assert(response.ok);
    const { messages } = await response.json();
    const match = messages?.find((message) => message.To.some((recipient) => recipient.Address === email)
      && subject.test(message.Subject));
    if (match) {
      const response = await fetch(`${inbox}/api/v1/message/${encodeURIComponent(match.ID)}`, {
        signal: AbortSignal.timeout(5000),
      });
      assert(response.ok);
      const body = await response.json();
      assert.match(body.HTML ?? body.Text ?? '', /\/auth\/v1\/verify\?/);
      return;
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  assert.fail('Message not found in Mailpit');
}

await check('Parent invitation arrived in local Mailpit with an Auth link', async () => {
  await received(emailFor('PARENT'), /invit/i);
});
await check('Student password recovery arrived in local Mailpit with an Auth link', async () => {
  const { error } = await newClient().auth.resetPasswordForEmail(emailFor('STUDENT'), {
    redirectTo: 'http://localhost:3000/auth/account',
  });
  assert(!error);
  await received(emailFor('STUDENT'), /reset|recover/i);
});
await check('Authenticated school membership is cleared by logout', async () => {
  const client = clients.get('STUDENT');
  const { error } = await client.auth.signOut();
  const { data } = await client.auth.getSession();
  assert(!error && !data.session);
});

process.exitCode = failures ? 1 : 0;
