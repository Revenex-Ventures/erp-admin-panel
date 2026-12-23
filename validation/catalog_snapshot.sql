-- Read-only deployment metadata. Review the export before sharing it.
begin read only;
set local statement_timeout = '15s';
set local search_path = pg_catalog;

with relations as (
  select c.oid, n.nspname as schema_name, c.relname as name, c.relkind,
         c.relrowsecurity as rls, c.relforcerowsecurity as force_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'm')
    and (n.nspname in ('public', 'erp_private') or (n.nspname = 'storage' and c.relname in ('objects', 'buckets')))
), routines as (
  select p.oid, n.nspname as schema_name, p.proname as name,
         pg_get_function_identity_arguments(p.oid) as arguments,
         pg_get_function_result(p.oid) as result, p.prosecdef as security_definer,
         md5(p.prosrc) as body_fingerprint
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prokind in ('f', 'p') and n.nspname in ('public', 'erp_private')
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
), roles as (
  select oid, rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
), entries as (
  select 'relation' as kind, schema_name || '.' || name as key, to_jsonb(r) - 'oid' as definition from relations r
  union all
  select 'column', r.schema_name || '.' || r.name || '.' || a.attname,
         jsonb_build_object('type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated)
  from relations r join pg_attribute a on a.attrelid=r.oid where a.attnum > 0 and not a.attisdropped
  union all
  select 'constraint', r.schema_name || '.' || r.name || '.' || c.conname, to_jsonb(pg_get_constraintdef(c.oid))
  from relations r join pg_constraint c on c.conrelid=r.oid
  union all
  select 'index', r.schema_name || '.' || r.name || '.' || i.relname, to_jsonb(pg_get_indexdef(i.oid))
  from relations r join pg_index x on x.indrelid=r.oid join pg_class i on i.oid=x.indexrelid
  union all
  select 'policy', p.schemaname || '.' || p.tablename || '.' || p.policyname,
         to_jsonb(p) - 'schemaname' - 'tablename' - 'policyname'
  from pg_policies p join relations r on r.schema_name=p.schemaname and r.name=p.tablename
  union all
  select 'routine', schema_name || '.' || name || '(' || arguments || ')', to_jsonb(f) - 'oid' from routines f
  union all
  select 'table-grant', r.schema_name || '.' || r.name || ':' || u.rolname,
         jsonb_build_object('select',has_table_privilege(u.oid,r.oid,'select'),'insert',has_table_privilege(u.oid,r.oid,'insert'),
           'update',has_table_privilege(u.oid,r.oid,'update'),'delete',has_table_privilege(u.oid,r.oid,'delete'))
  from relations r cross join roles u
  union all
  select 'column-write-grant', r.schema_name || '.' || r.name || '.' || a.attname || ':' || u.rolname,
         jsonb_build_object('insert',has_column_privilege(u.oid,r.oid,a.attnum,'insert'),
                            'update',has_column_privilege(u.oid,r.oid,a.attnum,'update'))
  from relations r join pg_attribute a on a.attrelid=r.oid cross join roles u
  where a.attnum > 0 and not a.attisdropped
    and ((not has_table_privilege(u.oid,r.oid,'insert') and has_column_privilege(u.oid,r.oid,a.attnum,'insert'))
      or (not has_table_privilege(u.oid,r.oid,'update') and has_column_privilege(u.oid,r.oid,a.attnum,'update')))
  union all
  select 'trigger', r.schema_name || '.' || r.name || '.' || t.tgname,
         jsonb_build_object('enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid))
  from relations r join pg_trigger t on t.tgrelid=r.oid where not t.tgisinternal
  union all
  select 'function-grant', f.schema_name || '.' || f.name || '(' || f.arguments || '):' || u.rolname,
         to_jsonb(has_function_privilege(u.oid,f.oid,'execute')) from routines f cross join roles u
  union all
  select 'realtime', p.schemaname || '.' || p.tablename,
         jsonb_build_object('columns',p.attnames,'filter',p.rowfilter)
  from pg_publication_tables p where p.pubname='supabase_realtime'
  union all
  select 'bucket', id, jsonb_build_object('public',public,'file_size_limit',file_size_limit,'allowed_mime_types',allowed_mime_types)
  from storage.buckets where id='erp-documents'
)
select jsonb_build_object(
  'catalog_version', 1,
  'migration_ledger_present', to_regclass('supabase_migrations.schema_migrations') is not null,
  'entries', coalesce(jsonb_object_agg(kind || ':' || key, definition),'{}'::jsonb)
) as snapshot
from entries;

rollback;
