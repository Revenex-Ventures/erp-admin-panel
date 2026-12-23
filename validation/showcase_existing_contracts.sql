-- Read-only source recovery for contracts present only in the hosted showcase.
-- Review definitions for sensitive literals before sharing the JSON result.
begin read only;
set local statement_timeout = '15s';
set local search_path = pg_catalog;

with routines as (
  select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
         pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prokind = 'f' and (
    (n.nspname = 'public' and p.proname in (
      'get_student_card', 'revoke_student_card', 'scan_student_card',
      'lookup_student_card', 'issue_student_card', 'report_card_summary'
    )) or (n.nspname = 'erp_private' and p.proname = 'allocate_profile_card')
  )
), column_defaults as (
  select a.attname as name, pg_get_expr(d.adbin, d.adrelid) as definition
  from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = to_regclass('public.student_id_cards')
), triggers as (
  select t.tgname as name, pg_get_triggerdef(t.oid) as definition
  from pg_trigger t where not t.tgisinternal and (
    t.tgrelid = to_regclass('public.student_id_cards') or
    (t.tgrelid = to_regclass('public.students') and t.tgname = 'allocate_profile_card')
  )
)
select jsonb_build_object(
  'contract_export_version', 1,
  'server_version', current_setting('server_version'),
  'routines', coalesce((select jsonb_object_agg(name, definition) from routines), '{}'::jsonb),
  'student_card_defaults', coalesce((select jsonb_object_agg(name, definition) from column_defaults), '{}'::jsonb),
  'triggers', coalesce((select jsonb_object_agg(name, definition) from triggers), '{}'::jsonb)
) as existing_contracts;

rollback;
