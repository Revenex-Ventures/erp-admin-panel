-- Read-only comparison inventory. Run unchanged on isolated and authorized hosted
-- databases, then compare identities and fingerprints. Matching names are not
-- proof of equal grants, RLS expressions, function bodies, or behavior.
WITH expected_tables(name) AS (
 VALUES ('school_onboarding_requests'),('razorpay_orders'),('library_loans'),
 ('inventory_assignments'),('expenses'),('exams'),('result_publication_scopes'),
 ('notifications'),('notices'),('leave_requests'),('marks'),('assignments'),
 ('assignment_submissions'),('attendance'),('students'),('fee_records')
), expected_rpc(name) AS (
 VALUES ('submit_school_onboarding'),('review_school_onboarding'),('activate_school_onboarding'),
 ('issue_library_book'),('return_library_book'),('assign_inventory_asset'),('return_inventory_asset'),
 ('save_expense'),('configure_result_publication_scope'),('publish_result_batch'),
 ('write_notice'),('request_leave'),('decide_leave'),('submit_assignment'),('save_roll_call')
), expected_triggers(tbl,name) AS (
 VALUES ('notices','notice_inbox_event'),('leave_requests','leave_inbox_event'),
 ('marks','notify_published_result'),('assignments','assignment_publication_event')
), checks AS (
 SELECT 'relation' AS category, e.name AS object_name,
 CASE WHEN c.oid IS NULL THEN 'missing' ELSE
 format('RLS=%s | policies=%s | realtime=%s',c.relrowsecurity,
 (SELECT count(*) FROM pg_policy WHERE polrelid=c.oid),
 EXISTS(SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime'
 AND schemaname='public' AND tablename=e.name)) END AS detail
 FROM expected_tables e LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||e.name)
 UNION ALL
 SELECT 'rpc',e.name,CASE WHEN p.oid IS NULL THEN 'missing' ELSE
 format('%s | definition fingerprint=%s',pg_get_function_identity_arguments(p.oid),
 md5(pg_get_functiondef(p.oid))) END
 FROM expected_rpc e LEFT JOIN pg_proc p ON p.pronamespace='public'::regnamespace
 AND p.proname=e.name AND p.prokind='f'
 UNION ALL
 SELECT 'trigger',e.tbl||'.'||e.name,CASE WHEN t.oid IS NULL THEN 'missing'
 ELSE format('mode=%s | handler=%s | fingerprint=%s',t.tgenabled,t.tgfoid::regprocedure,
 md5(pg_get_functiondef(t.tgfoid))) END
 FROM expected_triggers e LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass('public.'||e.tbl)
 AND t.tgname=e.name AND NOT t.tgisinternal
 UNION ALL
 SELECT 'policy',tablename||'.'||policyname,format('%s | %s | roles=%s | predicate fingerprint=%s',
 cmd,permissive,roles,md5(jsonb_build_array(qual,with_check)::text))
 FROM pg_policies WHERE schemaname='public' AND tablename IN
 ('notifications','razorpay_orders','library_loans','inventory_assignments','result_publication_scopes')
)
SELECT category,object_name,detail FROM checks ORDER BY 1,2,3;

-- Explicit migration 46 and 48 comparison points. Keep full definitions in
-- private operator evidence only; the inventory above records fingerprints.
SELECT policyname,cmd,permissive,roles,
 md5(jsonb_build_array(qual,with_check)::text) AS predicate_fingerprint
FROM pg_policies WHERE schemaname='public' AND tablename='razorpay_orders'
ORDER BY policyname;
SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,
 md5(pg_get_functiondef(p.oid)) AS body_fingerprint
FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
 AND p.proname='save_expense' AND p.prokind='f'
ORDER BY arguments;
