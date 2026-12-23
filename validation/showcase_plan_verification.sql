-- Read-only review queries for the consolidated execution plan. No DDL or row mutations.
begin read only;
set local statement_timeout='30s';
set local jit=off;

with targets(name) as (values
 ('offline_fee_receipts'),('expenses'),('pta_members'),('pta_meetings'),
 ('admission_applications'),('fee_structure_drafts'),('fee_refunds'),('payment_events'),
 ('school_payment_settings'),('transport_allocations'),('record_revisions'),
 ('school_login_codes'),('push_devices'),('account_request_limits')
)
select t.name, c.oid is not null as present, c.relrowsecurity as rls_enabled,
 (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=t.name) as policies,
 has_table_privilege('anon',c.oid,'select') as anon_select,
 has_table_privilege('authenticated',c.oid,'insert') as client_direct_insert,
 has_table_privilege('authenticated',c.oid,'update') as client_direct_update,
 has_table_privilege('authenticated',c.oid,'delete') as client_direct_delete
from targets t left join pg_class c on c.oid=to_regclass('public.'||t.name) order by t.name;

select n.nspname as schema_name,c.relname as table_name,k.conname,pg_get_constraintdef(k.oid) as definition,k.convalidated
from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','erp_private') order by 1,2,3;

select schemaname,tablename,indexname,indexdef from pg_indexes
where schemaname in ('public','erp_private') order by 1,2,3;

select n.nspname as schema_name,c.relname as table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) as definition
from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','erp_private') and not t.tgisinternal order by 1,2,3;

select schemaname,tablename,policyname,cmd,roles,qual,with_check from pg_policies
where schemaname in ('public','erp_private') order by 1,2,3;

select n.nspname as schema_name,p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
 p.prosecdef as security_definer,p.proconfig,
 has_function_privilege('anon',p.oid,'execute') as anon_execute,
 has_function_privilege('authenticated',p.oid,'execute') as client_execute,
 has_function_privilege('service_role',p.oid,'execute') as service_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','erp_private') and p.prokind='f'
 and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
order by 1,2,3;

select schemaname,tablename from pg_publication_tables where pubname='supabase_realtime' order by 1,2;
select to_regclass('supabase_migrations.schema_migrations') is not null as ledger_present;
rollback;
