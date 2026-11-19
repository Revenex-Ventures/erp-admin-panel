-- Disposable Supabase shim for local validation only. Never applied anywhere real.
do $$ begin
  begin create role anon nologin; exception when duplicate_object then null; end;
  begin create role authenticated nologin; exception when duplicate_object then null; end;
  begin create role service_role nologin; exception when duplicate_object then null; end;
end $$;
grant usage on schema public to anon, authenticated;
create extension if not exists pgcrypto;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);
-- auth.uid() reads the per-transaction JWT claim GUC, mirroring Supabase.
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  name text primary key,
  bucket_id text references storage.buckets(id),
  owner_id uuid
);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant select, insert on storage.buckets to authenticated;
grant select, insert on storage.objects to authenticated;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create publication supabase_realtime;
