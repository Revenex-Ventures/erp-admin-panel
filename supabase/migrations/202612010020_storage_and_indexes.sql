begin;
-- Indexes for the panel's query patterns (migration 20).
--
-- Storage and notifications need no policy change. The Android base schema
-- already provides what the plan asked for here:
--  * bucket erp-documents is private (public=false), 10 MB, PDF/JPEG/PNG/DOCX;
--  * object paths must equal school/session/owner/file-id (file_metadata check),
--    and storage policies erp_file_upload / erp_file_read / erp_unlinked_file_delete
--    key off file_metadata, whose RLS is tenant-scoped (0001, 0003);
--  * notifications has column-level UPDATE(is_read) and a recipient-only
--    update policy (0001 lines 290-293), so mark-as-read is a plain update.
-- validation/storage_notifications.test.mjs proves those claims. This file
-- only adds the indexes the panel's own queries need. Additive, re-runnable.

-- Account-change rate limit in the admin-accounts function:
--   audit_logs where actor_id = ? and table_name = 'accounts' and created_at >= ?
create index if not exists audit_logs_actor_time
 on public.audit_logs (actor_id, created_at desc);

-- Activity page: newest audit rows for the signed-in school and session.
create index if not exists audit_logs_scope_time
 on public.audit_logs (school_id, session_id, created_at desc);

-- Unread badge and "mark all read" touch only unread rows.
create index if not exists notifications_unread
 on public.notifications (recipient_id) where not is_read;

-- Rollback: drop index audit_logs_actor_time, audit_logs_scope_time, notifications_unread.
commit;
