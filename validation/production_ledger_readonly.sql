-- Run this existence check first. A false result means the ledger is unavailable.
begin read only;
set local statement_timeout = '15s';

select to_regclass('supabase_migrations.schema_migrations') is not null as ledger_present;

rollback;

-- If ledger_present is true, run this separately to export version and name.
-- begin read only;
-- select m.version, to_jsonb(m)->>'name' as name
-- from supabase_migrations.schema_migrations as m
-- order by m.version;
-- rollback;
