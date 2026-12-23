-- 202612120028_push_devices_and_delivery
-- Reason: opt-in FCM push for the Admin web app and the Android client, keeping the
-- database inbox as the source of truth. This migration adds storage and a delivery
-- outbox only; the dispatcher is the `push-dispatch` Edge Function.
-- 1. push_devices stores one active token per user + device. Users manage only their
--    own rows through RPCs; no client reads another user's token.
-- 2. push_delivery is a service-only outbox. An AFTER INSERT trigger on notifications
--    enqueues one row per active device of the recipient. Delivery rows carry no token.
-- 3. claim/complete/revoke RPCs are service-role only and use SKIP LOCKED so several
--    dispatcher runs do not send the same notification twice.
-- Rollback: drop trigger notification_push_enqueue on notifications; drop the functions;
-- drop tables public.push_delivery and public.push_devices.
begin;

create table public.push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 school_id text not null,
 session_id text not null,
 device_id text not null check (char_length(device_id) between 1 and 200),
 platform text not null check (platform in ('ANDROID','WEB')),
 app text not null check (app in ('com.revenex.erp','com.revenex.erp.review','admin-web')),
 token text not null check (char_length(token) between 20 and 4096),
 label text not null default '' check (char_length(label) <= 120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 revoked_at timestamptz,
 unique (user_id, device_id)
);
create unique index push_devices_active_token on public.push_devices(token) where revoked_at is null;
create index push_devices_active_user on public.push_devices(user_id) where revoked_at is null;
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;
grant select on public.push_devices to authenticated;
create policy push_devices_read_own on public.push_devices for select to authenticated
 using (user_id = auth.uid());

create table public.push_delivery (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,
 session_id text not null,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 notification_id uuid references public.notifications(id) on delete cascade,
 device_id uuid references public.push_devices(id) on delete set null,
 platform text not null,
 status text not null default 'PENDING' check (status in ('PENDING','SENDING','SENT','FAILED','SKIPPED')),
 attempts integer not null default 0 check (attempts between 0 and 10),
 next_attempt_at timestamptz not null default now(),
 provider_message_id text,
 error_code text,
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 unique (notification_id, device_id)
);
create index push_delivery_due on public.push_delivery(next_attempt_at) where status in ('PENDING','SENDING');
create index push_delivery_recipient on public.push_delivery(recipient_id, created_at desc);
alter table public.push_delivery enable row level security;
revoke all on public.push_delivery from public, anon, authenticated;
grant select, insert, update, delete on public.push_delivery to service_role;

create or replace function erp_private.enqueue_push_deliveries() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.push_delivery(school_id,session_id,recipient_id,notification_id,device_id,platform)
 select new.school_id,new.session_id,new.recipient_id,new.id,d.id,d.platform
 from public.push_devices d
 where d.user_id=new.recipient_id and d.revoked_at is null
  and d.school_id=new.school_id and d.session_id=new.session_id
 on conflict (notification_id,device_id) do nothing;
 return new;
end $$;
revoke all on function erp_private.enqueue_push_deliveries() from public, anon, authenticated;
drop trigger if exists notification_push_enqueue on public.notifications;
create trigger notification_push_enqueue after insert on public.notifications
 for each row execute function erp_private.enqueue_push_deliveries();

create function public.register_push_device(p_device_id text,p_platform text,p_app text,p_token text,p_label text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; v_device text := btrim(coalesce(p_device_id,'')); v_token text := btrim(coalesce(p_token,''));
 v_label text := left(btrim(coalesce(p_label,'')),120); d public.push_devices;
begin
 select * into a from public.profiles where id=auth.uid() and deactivated_at is null;
 if not found then raise exception 'School sign-in required' using errcode='42501'; end if;
 if p_platform not in ('ANDROID','WEB') or p_app not in ('com.revenex.erp','com.revenex.erp.review','admin-web') then
  raise exception 'Unknown push platform' using errcode='22023'; end if;
 if length(v_device) not between 1 and 200 or length(v_token) not between 20 and 4096 then
  raise exception 'Invalid device registration' using errcode='22023'; end if;
 -- A token can only belong to one active account, and one device has one active token.
 update public.push_devices set revoked_at=now(), updated_at=now()
  where token=v_token and (user_id<>a.id or device_id<>v_device) and revoked_at is null;
 update public.push_devices set revoked_at=now(), updated_at=now()
  where user_id=a.id and device_id=v_device and token<>v_token and revoked_at is null;
 insert into public.push_devices(user_id,school_id,session_id,device_id,platform,app,token,label)
 values(a.id,a.school_id,a.session_id,v_device,p_platform,p_app,v_token,v_label)
 on conflict (user_id,device_id) do update set school_id=excluded.school_id,session_id=excluded.session_id,
  platform=excluded.platform,app=excluded.app,token=excluded.token,label=excluded.label,
  updated_at=now(),last_seen_at=now(),revoked_at=null
 returning * into d;
 return jsonb_build_object('id',d.id,'device_id',d.device_id,'platform',d.platform,'app',d.app);
end $$;
revoke all on function public.register_push_device(text,text,text,text,text) from public, anon;
grant execute on function public.register_push_device(text,text,text,text,text) to authenticated;

create function public.unregister_push_device(p_device_id text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 delete from public.push_devices where user_id=auth.uid() and device_id=btrim(coalesce(p_device_id,''));
 if not found then return false; end if;
 return true;
end $$;
revoke all on function public.unregister_push_device(text) from public, anon;
grant execute on function public.unregister_push_device(text) to authenticated;

-- Move rows whose device or notification disappeared out of the due queue.
create function public.claim_push_deliveries(p_limit integer) returns table(
 delivery_id uuid, token text, platform text, title text, message text, category text, notification_id uuid, attempt integer)
language plpgsql security definer set search_path='' as $$
begin
 if p_limit is null or p_limit < 1 or p_limit > 100 then
  raise exception 'Invalid batch size' using errcode='22023'; end if;
 update public.push_delivery d set status='SKIPPED', error_code='MISSING_DEVICE_OR_NOTIFICATION'
  where d.status in ('PENDING','SENDING')
   and (d.notification_id is null or not exists(
    select 1 from public.push_devices x where x.id=d.device_id and x.revoked_at is null));
 return query
 with picked as (
  select d.id from public.push_delivery d
  where d.status in ('PENDING','SENDING') and d.next_attempt_at <= now()
  order by d.next_attempt_at
  for update skip locked
  limit p_limit
 ), marked as (
  update public.push_delivery d set status='SENDING', attempts=d.attempts+1,
   next_attempt_at=now()+interval '5 minutes'
  from picked p where d.id=p.id
  returning d.*
 )
 select m.id, x.token, m.platform, n.title, n.message, n.category, m.notification_id, m.attempts
 from marked m
 join public.push_devices x on x.id=m.device_id and x.revoked_at is null
 join public.notifications n on n.id=m.notification_id;
end $$;
revoke all on function public.claim_push_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_push_deliveries(integer) to service_role;

create function public.complete_push_delivery(p_id uuid,p_status text,p_provider_id text default null,p_error text default null,p_retry_after integer default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare d public.push_delivery;
begin
 if p_status not in ('SENT','FAILED','SKIPPED') then raise exception 'Unknown delivery status' using errcode='22023'; end if;
 select * into d from public.push_delivery where id=p_id for update;
 if not found then return false; end if;
 if p_status='SENT' then
  update public.push_delivery set status='SENT', sent_at=now(), provider_message_id=left(coalesce(p_provider_id,''),300),
   error_code=null where id=p_id;
 elsif p_status='SKIPPED' then
  update public.push_delivery set status='SKIPPED', error_code=left(coalesce(p_error,'SKIPPED'),120) where id=p_id;
 elsif p_retry_after is not null and d.attempts < 5 then
  update public.push_delivery set status='PENDING', error_code=left(coalesce(p_error,'RETRY'),120),
   next_attempt_at=now()+make_interval(secs=>greatest(5,least(p_retry_after,3600))) where id=p_id;
 else
  update public.push_delivery set status='FAILED', error_code=left(coalesce(p_error,'FAILED'),120) where id=p_id;
 end if;
 return true;
end $$;
revoke all on function public.complete_push_delivery(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.complete_push_delivery(uuid,text,text,text,integer) to service_role;

create function public.revoke_push_device(p_token text,p_reason text default '') returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 update public.push_devices set revoked_at=now(), updated_at=now()
  where token=btrim(coalesce(p_token,'')) and revoked_at is null;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.revoke_push_device(text,text) from public, anon, authenticated;
grant execute on function public.revoke_push_device(text,text) to service_role;

commit;
