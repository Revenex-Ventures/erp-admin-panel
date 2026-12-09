-- ==============================================================================
-- DEMO RESET. Removes the synthetic demo schools and their login accounts.
-- Run supabase/seed.sql afterwards to recreate them.
--
-- DESIGN: the database itself refuses to run this unless EVERY school in the
-- database is a demo school (id starting 'school_demo_'). A database that holds
-- any real school fails the check and nothing is deleted. The scripts/demo-reset.mjs
-- wrapper adds environment and host checks on top, but this check does not
-- depend on it.
--
-- Run as a privileged role (the Supabase `postgres` role), never from the app.
-- ==============================================================================
begin;

do $$
declare other text;
begin
  select string_agg(id, ', ') into other from public.schools where id not like 'school_demo\_%' escape '\';
  if other is not null then
    raise exception 'DEMO RESET REFUSED: this database holds non-demo schools (%). Nothing was deleted.', other
      using errcode = 'P0001';
  end if;
end $$;

do $$
declare
  demo_schools text[] := array(select id from public.schools where id like 'school_demo\_%' escape '\');
  demo_users uuid[] := array(select id from public.profiles where school_id = any(select id from public.schools where id like 'school_demo\_%' escape '\'));
  t record;
  pass integer := 0;
  pending boolean := true;
  deleted bigint;
begin
  -- Delete tenant rows table by table; a foreign key refusal just means "try
  -- again after the dependants are gone". Bounded so it cannot loop forever.
  while pending and pass < 12 loop
    pending := false; pass := pass + 1;
    for t in
      select c.table_name from information_schema.columns c
      join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
      where c.table_schema = 'public' and c.column_name = 'school_id'
        and c.table_name not in ('schools', 'academic_sessions', 'profiles')
    loop
      begin
        execute format('delete from public.%I where school_id = any($1)', t.table_name) using demo_schools;
        get diagnostics deleted = row_count;
      exception when foreign_key_violation then
        pending := true;
      end;
    end loop;
  end loop;

  begin
    delete from public.profiles where school_id = any(demo_schools);
    delete from public.academic_sessions where school_id = any(demo_schools);
    delete from public.schools where id = any(demo_schools);
  exception when foreign_key_violation then
    raise exception 'DEMO RESET FAILED: a table still references the demo schools after % passes. Rolled back.', pass;
  end;

  if to_regclass('auth.identities') is not null then delete from auth.identities where user_id = any(demo_users); end if;
  if to_regclass('auth.users') is not null then delete from auth.users where id = any(demo_users); end if;
end $$;

commit;
