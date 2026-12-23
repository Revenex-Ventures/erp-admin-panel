-- Harden migration 28 without replaying/replacing its table definitions.
-- Server-only queue; at-least-once delivery, bounded to five attempts. FCM cannot
-- atomically commit with PostgreSQL: a crash after send may cause a duplicate.
-- Rollback requires stopping dispatch first; retain attempt history for diagnosis.
begin;

create table public.push_delivery_attempts (
 delivery_id uuid not null references public.push_delivery(id) on delete cascade,
 attempt integer not null check (attempt between 1 and 5),
 started_at timestamptz not null default now(),
 completed_at timestamptz,
 outcome text check (outcome in ('SENT','FAILED','SKIPPED','RETRY','LEASE_EXPIRED')),
 error_code text check (char_length(error_code) <= 120),
 primary key (delivery_id, attempt)
);
alter table public.push_delivery_attempts enable row level security;
revoke all on public.push_delivery_attempts from public, anon, authenticated;
grant select on public.push_delivery_attempts to service_role;

create or replace function public.claim_push_deliveries(p_limit integer) returns table(
 delivery_id uuid, token text, platform text, title text, message text, category text, notification_id uuid, attempt integer)
language plpgsql security definer set search_path='' as $$
begin
 if p_limit is null or p_limit < 1 or p_limit > 100 then
  raise exception 'Invalid batch size' using errcode='22023'; end if;

 -- Recheck ownership and tenant at delivery time, including deactivation and
 -- profile/session changes after the notification was originally enqueued.
 update public.push_delivery d set status='SKIPPED', error_code='RECIPIENT_OR_DEVICE_UNAVAILABLE'
 where d.status in ('PENDING','SENDING') and not exists (
  select 1 from public.push_devices x
  join public.profiles p on p.id=x.user_id and p.deactivated_at is null
  join public.notifications n on n.id=d.notification_id
  where x.id=d.device_id and x.revoked_at is null
   and x.user_id=d.recipient_id and n.recipient_id=d.recipient_id
   and x.school_id=d.school_id and p.school_id=d.school_id and n.school_id=d.school_id
   and x.session_id=d.session_id and p.session_id=d.session_id and n.session_id=d.session_id
 );

 update public.push_delivery_attempts a set completed_at=now(),outcome='SKIPPED',error_code='RECIPIENT_OR_DEVICE_UNAVAILABLE'
 from public.push_delivery d where a.delivery_id=d.id and a.completed_at is null and d.status='SKIPPED';

 update public.push_delivery_attempts a set completed_at=now(),outcome='LEASE_EXPIRED',error_code='LEASE_EXPIRED'
 from public.push_delivery d where a.delivery_id=d.id and a.completed_at is null
  and d.status='SENDING' and d.next_attempt_at<=now();

 update public.push_delivery set status='FAILED',error_code='ATTEMPTS_EXHAUSTED'
 where status in ('PENDING','SENDING') and attempts>=5 and next_attempt_at<=now();

 return query
 with picked as (
  select d.id from public.push_delivery d
  where d.status in ('PENDING','SENDING') and d.next_attempt_at<=now() and d.attempts<5
  order by d.next_attempt_at,d.id for update skip locked limit p_limit
 ), marked as (
  update public.push_delivery d set status='SENDING',attempts=d.attempts+1,
   next_attempt_at=now()+interval '5 minutes'
  from picked p where d.id=p.id returning d.*
 ), history as (
  insert into public.push_delivery_attempts as a(delivery_id,attempt)
  select m.id,m.attempts from marked m returning a.delivery_id
 )
 select m.id,x.token,m.platform,'Revenex'::text,'You have a new school notification.'::text,
  n.category,m.notification_id,m.attempts
 from marked m join history h on h.delivery_id=m.id
 join public.push_devices x on x.id=m.device_id
 join public.notifications n on n.id=m.notification_id;
end $$;

-- Attempt is a fencing value: a worker whose lease expired cannot acknowledge
-- a later worker's claim. The old unfenced completion RPC is closed.
revoke all on function public.complete_push_delivery(uuid,text,text,text,integer) from service_role;
create function public.complete_push_delivery_attempt(
 p_id uuid,p_attempt integer,p_status text,p_provider_id text default null,
 p_error text default null,p_retry_after integer default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare d public.push_delivery; retry boolean;
begin
 if p_status is null or p_status not in ('SENT','FAILED','SKIPPED') then
  raise exception 'Unknown delivery status' using errcode='22023'; end if;
 select * into d from public.push_delivery where id=p_id for update;
 if not found or d.status<>'SENDING' or p_attempt is distinct from d.attempts
  or d.next_attempt_at<=now() then return false; end if;
 retry := p_status='FAILED' and p_retry_after is not null and d.attempts<5;
 update public.push_delivery set
  status=case when retry then 'PENDING' else p_status end,
  sent_at=case when p_status='SENT' then now() else null end,
  provider_message_id=case when p_status='SENT' then left(p_provider_id,300) else null end,
  error_code=case when p_status='SENT' then null else left(coalesce(p_error,p_status),120) end,
  next_attempt_at=case when retry then now()+make_interval(secs=>greatest(5,least(p_retry_after,3600))) else next_attempt_at end
 where id=p_id;
 update public.push_delivery_attempts set completed_at=now(),
  outcome=case when retry then 'RETRY' else p_status end,
  error_code=case when p_status='SENT' then null else left(coalesce(p_error,p_status),120) end
 where delivery_id=p_id and attempt=p_attempt;
 return true;
end $$;
revoke all on function public.complete_push_delivery_attempt(uuid,integer,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.complete_push_delivery_attempt(uuid,integer,text,text,text,integer) to service_role;

-- Inactive users cannot continue reading device tokens with an old JWT.
drop policy push_devices_read_own on public.push_devices;
create policy push_devices_read_own on public.push_devices for select to authenticated
 using (user_id=auth.uid() and erp_private.school_member(school_id));

commit;
