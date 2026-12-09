// Storage tenancy and notification read-state (base schema behaviour the
// panel relies on) plus migration 20 indexes. Run: node validation/storage_notifications.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();

// A second tenant with its own admin.
const X_ADMIN = '00000000-0000-0000-0000-0000000000f1';
await db.query(`insert into auth.users(id,email) values ($1,'x-admin@test')`, [X_ADMIN]);
await db.query(`insert into public.schools(id,name) values ('sch_x','School X')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('ses_x','sch_x','2026')`);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,'sch_x','ses_x','ADMIN','X Admin','x-admin@test')`, [X_ADMIN]);

// --- indexes (migration 20) ---
const idx = (await db.query(`select indexname from pg_indexes where schemaname='public' and indexname in ('audit_logs_actor_time','audit_logs_scope_time','notifications_unread')`)).rows.map((r) => r.indexname);
check(idx.length === 3, `migration 20 indexes exist (${idx.join(', ')})`);

// --- bucket posture ---
const bucket = (await db.query(`select public, file_size_limit from storage.buckets where id='erp-documents'`)).rows[0];
check(bucket.public === false, 'erp-documents bucket is private after the base migrations');
check(Number(bucket.file_size_limit) === 10485760, 'bucket size limit is 10 MB');

// --- storage object isolation ---
const fileId = '11111111-aaaa-bbbb-cccc-000000000001';
const path = `${SCHOOL}/${SESSION}/${IDS.admin}/${fileId}`;
await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes) values ($1,$2,$3,$4,$5,'report.pdf','application/pdf',1000)`,
  [fileId, SCHOOL, SESSION, IDS.admin, path]);
await db.query(`insert into storage.objects(bucket_id,name) values ('erp-documents',$1)`, [path]);

const visible = async (uid) => Number((await asUser(uid, `select count(*) c from storage.objects where bucket_id='erp-documents' and name=$1`, [path]))[0].c);
check((await visible(IDS.admin)) === 1, 'owner admin can read the object');
check((await visible(IDS.principal)) === 1, 'same-school principal can read the object');
check((await visible(X_ADMIN)) === 0, 'admin of another school cannot read the object');
check((await visible(IDS.parent)) === 0, 'same-school parent without a grant cannot read the object');

// Another school cannot plant an object under this school's path.
await rejectsWith(
  asUser(X_ADMIN, `insert into storage.objects(bucket_id,name) values ('erp-documents',$1)`, [`${SCHOOL}/${SESSION}/${X_ADMIN}/22222222-aaaa-bbbb-cccc-000000000002`]),
  '42501', 'cross-tenant object upload is denied');
// Metadata cannot be forged for another school's path either.
await rejectsWith(
  asUser(X_ADMIN, `insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes) values ('33333333-aaaa-bbbb-cccc-000000000003',$1,$2,$3,$4,'x.pdf','application/pdf',10)`,
    [SCHOOL, SESSION, X_ADMIN, `${SCHOOL}/${SESSION}/${X_ADMIN}/33333333-aaaa-bbbb-cccc-000000000003`]),
  '42501', 'cross-tenant file_metadata insert is denied');

// --- notification read-state ---
await db.query(`insert into public.notifications(id,school_id,session_id,recipient_id,title,message) values
  ('aaaaaaaa-0000-0000-0000-000000000001',$1,$2,$3,'For parent','m'),
  ('aaaaaaaa-0000-0000-0000-000000000002',$1,$2,$4,'For admin','m')`, [SCHOOL, SESSION, IDS.parent, IDS.admin]);
const own = await asUser(IDS.parent, `update public.notifications set is_read=true where id='aaaaaaaa-0000-0000-0000-000000000001' returning id`);
check(own.length === 1, 'recipient can mark their own notification read');
const foreign = await asUser(IDS.parent, `update public.notifications set is_read=true where id='aaaaaaaa-0000-0000-0000-000000000002' returning id`);
check(foreign.length === 0, "a user cannot mark someone else's notification read");
await rejectsWith(asUser(IDS.parent, `update public.notifications set title='hacked' where id='aaaaaaaa-0000-0000-0000-000000000001'`), '42501', 'only is_read is updatable');
const stillUnread = (await db.query(`select is_read from public.notifications where id='aaaaaaaa-0000-0000-0000-000000000002'`)).rows[0].is_read;
check(stillUnread === false, "the other user's notification stayed unread");

finish('Storage and notifications test');
