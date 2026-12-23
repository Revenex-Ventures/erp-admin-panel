// Push device registry and delivery outbox (migration 202612120028).
// Run: node validation/push_delivery.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

async function asService(sql, p = []) {
  await db.exec('begin');
  try {
    await db.exec('set local role service_role');
    const res = await db.query(sql, p);
    await db.exec('commit');
    return res.rows;
  } catch (err) {
    await db.exec('rollback');
    throw err;
  }
}
const svc = (sql, p = []) => asService(sql, p).then((r) => r[0]);
const register = (uid, device, token, platform = 'ANDROID', app = 'com.revenex.erp') =>
  asUser(uid, 'select public.register_push_device($1,$2,$3,$4) as r', [device, platform, app, token]).then((r) => r[0].r);
const notify = (title, recipient = IDS.parent) => db.query(
  `insert into public.notifications(school_id,session_id,recipient_id,title,message,category)
   values ($1,$2,$3,$4,'Body','SYSTEM') returning id`,
  [SCHOOL, SESSION, recipient, title],
).then((r) => r.rows[0].id);
const claim = (limit = 10) => asService('select * from public.claim_push_deliveries($1)', [limit]);
const complete = (id, status, provider = null, error = null, retry = null) =>
  delivery(id).then((row) => svc('select public.complete_push_delivery_attempt($1,$2,$3,$4,$5,$6) as r', [id, row.attempts, status, provider, error, retry])).then((r) => r.r);
const delivery = (id) => q('select * from public.push_delivery where id=$1', [id]).then((r) => r[0]);

const TOKEN_1 = 'fcm-token-aaaaaaaaaaaaaaaaaaaa';
const TOKEN_2 = 'fcm-token-bbbbbbbbbbbbbbbbbbbb';

// ------------------------------------------------------------- registration
const d1 = await register(IDS.parent, 'device-parent-1', TOKEN_1);
check(d1.device_id === 'device-parent-1' && d1.platform === 'ANDROID', 'a parent registers a device');
check((await q('select token from public.push_devices where id=$1', [d1.id]))[0].token === TOKEN_1, 'the token is stored');
check((await asUser(IDS.parent, 'select count(*)::int as n from public.push_devices'))[0].n === 1, 'a user reads only their own devices');
check((await asUser(IDS.teacher, 'select count(*)::int as n from public.push_devices'))[0].n === 0, "another user cannot read the parent's devices");
await rejectsWith(
  asUser(IDS.parent, `insert into public.push_devices(user_id,school_id,session_id,device_id,platform,app,token) values ($1,$2,$3,'x','ANDROID','com.revenex.erp',$4)`, [IDS.parent, SCHOOL, SESSION, TOKEN_2]),
  '42501',
  'direct device inserts are closed',
);

// ------------------------------------------------------------- enqueue on notify
const n1 = await notify('First push');
const rows1 = await q('select * from public.push_delivery where notification_id=$1', [n1]);
check(rows1.length === 1 && rows1[0].status === 'PENDING' && rows1[0].device_id === d1.id, 'a notification enqueues one delivery per active device');

const claimed = await claim();
const c1 = claimed.find((r) => r.notification_id === n1);
check(c1 && c1.token === TOKEN_1 && c1.title === 'Revenex' && c1.attempt === 1, 'claim returns the token and content and counts the attempt');
check((await delivery(c1.delivery_id)).status === 'SENDING', 'a claimed delivery is marked SENDING');
check((await claim()).length === 0, 'a claimed delivery is not claimed twice');

check(await complete(c1.delivery_id, 'SENT', 'projects/x/messages/1'), 'complete marks a sent delivery');
const sent = await delivery(c1.delivery_id);
check(sent.status === 'SENT' && sent.sent_at !== null && sent.provider_message_id === 'projects/x/messages/1', 'sent fields are stored');

// ------------------------------------------------------------- retry and permanent failure
const n2 = await notify('Retry push');
await claim();
const c2 = (await q('select * from public.push_delivery where notification_id=$1', [n2]))[0];
await complete(c2.id, 'FAILED', null, 'FCM_503', 120);
const retry = await delivery(c2.id);
check(retry.status === 'PENDING' && retry.attempts === 1 && retry.error_code === 'FCM_503', 'a retryable failure returns to PENDING with a future attempt');

const n3 = await notify('Permanent push');
await claim();
const c3 = (await q('select * from public.push_delivery where notification_id=$1', [n3]))[0];
await complete(c3.id, 'FAILED', null, 'FCM_400');
check((await delivery(c3.id)).status === 'FAILED', 'a non-retryable failure is terminal');

// ------------------------------------------------------------- token rotation and transfer
const d2 = await register(IDS.parent, 'device-parent-1', TOKEN_2);
check(d2.device_id === 'device-parent-1', 'the same device registers a rotated token');
check((await q('select 1 from public.push_devices where token=$1 and revoked_at is null', [TOKEN_1])).length === 0, 'the old token is no longer active');
check((await q('select revoked_at from public.push_devices where token=$1', [TOKEN_2]))[0].revoked_at === null, 'the new token is active');

await register(IDS.teacher, 'device-teacher-1', TOKEN_2);
check((await q(`select revoked_at from public.push_devices where token=$1 and user_id=$2`, [TOKEN_2, IDS.parent]))[0].revoked_at !== null, "a token transferred to another account revokes the previous owner's row");
const n4 = await notify('After transfer');
const after = await q('select * from public.push_delivery where notification_id=$1', [n4]);
check(after.length === 0, 'the parent now has no active device for new notifications');

// ------------------------------------------------------------- unregister and service revoke
await register(IDS.teacher, 'device-teacher-2', 'fcm-token-cccccccccccccccccccc');
check((await asUser(IDS.teacher, 'select public.unregister_push_device($1) as r', ['device-teacher-2']))[0].r === true, 'a user unregisters their own device');
check((await q(`select 1 from public.push_devices where device_id='device-teacher-2'`)).length === 0, 'unregister deletes the row');
check((await asUser(IDS.teacher, 'select public.unregister_push_device($1) as r', ['missing']))[0].r === false, 'unregistering an unknown device returns false');

await register(IDS.teacher, 'device-teacher-3', 'fcm-token-dddddddddddddddddddd');
check(await svc('select public.revoke_push_device($1,$2) as r', ['fcm-token-dddddddddddddddddddd', 'invalid']).then((r) => r.r) === 1, 'service role can revoke a token');
await rejectsWith(asUser(IDS.teacher, 'select public.revoke_push_device($1)', ['fcm-token-any']), '42501', 'a user cannot revoke tokens by value');

// ------------------------------------------------------------- service-only RPCs
await rejectsWith(asUser(IDS.teacher, 'select * from public.claim_push_deliveries(1)'), '42501', 'a signed-in user cannot claim deliveries');
await rejectsWith(asUser(IDS.teacher, `select public.complete_push_delivery(gen_random_uuid(),'SENT')`), '42501', 'a signed-in user cannot complete a delivery');
await rejectsWith(asUser(IDS.teacher, 'select count(*) from public.push_delivery'), '42501', 'delivery rows are closed to signed-in users');

// ------------------------------------------------------------- clean up a missing device
const n5 = await notify('Device later removed', IDS.teacher);
const c5 = (await q('select * from public.push_delivery where notification_id=$1', [n5]))[0];
check(c5 && c5.device_id, 'a teacher notification enqueues for the active teacher device');
await db.query('delete from public.push_devices where id=$1', [c5.device_id]);
await claim();
check((await delivery(c5.id)).status === 'SKIPPED', 'a delivery whose device disappeared is skipped');

// Deactivation and tenant changes after enqueue must cut off delivery.
await register(IDS.parent, 'privacy-device', 'privacy-token-12345678901234567890');
const privateNotice = await notify('Sensitive student text');
await db.query('update public.profiles set deactivated_at=now() where id=$1', [IDS.parent]);
check(!(await claim()).some((r) => r.notification_id === privateNotice), 'deactivated recipient gets no queued push');
check((await asUser(IDS.parent, 'select count(*)::int n from public.push_devices'))[0].n === 0, 'deactivated profile cannot read device tokens');
await db.query('update public.profiles set deactivated_at=null where id=$1', [IDS.parent]);

const staleNotice = await notify('Claim fencing');
const oldClaim = (await claim()).find((r) => r.notification_id === staleNotice);
await db.query("update public.push_delivery set next_attempt_at=now()-interval '1 second' where id=$1", [oldClaim.delivery_id]);
const newClaim = (await claim()).find((r) => r.notification_id === staleNotice);
check(newClaim.attempt === 2, 'expired lease can be reclaimed with a new attempt');
check(!(await svc("select public.complete_push_delivery_attempt($1,$2,'SENT') r", [oldClaim.delivery_id, oldClaim.attempt])).r, 'stale worker cannot complete a newer claim');
check(await complete(newClaim.delivery_id, 'SENT', 'provider-id'), 'current worker can complete');
check(!(await complete(newClaim.delivery_id, 'FAILED', null, 'STALE', 60)), 'terminal sent status cannot be regressed');
const history = await q('select outcome from public.push_delivery_attempts where delivery_id=$1 order by attempt', [newClaim.delivery_id]);
check(history.length === 2 && history[0].outcome === 'LEASE_EXPIRED' && history[1].outcome === 'SENT', 'attempt history records expiry and success');

const abandoned = await notify('Abandoned five times');
let abandonedId;
for (let i = 1; i <= 5; i += 1) {
  const row = (await claim()).find((r) => r.notification_id === abandoned);
  check(row?.attempt === i, `abandoned attempt ${i} claimed`);
  abandonedId = row.delivery_id;
  await db.query("update public.push_delivery set next_attempt_at=now()-interval '1 second' where id=$1", [abandonedId]);
}
check(!(await claim()).some((r) => r.notification_id === abandoned), 'exhausted job is never claimed a sixth time');
check((await delivery(abandonedId)).status === 'FAILED', 'exhausted abandoned job terminates without poisoning the queue');
await rejectsWith(asService("select public.complete_push_delivery($1,'SENT')", [abandonedId]), '42501', 'old unfenced worker RPC is closed');

finish('push delivery');
