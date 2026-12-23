-- Append-only payment event ledger and scoped operational reconciliation report.
-- Existing receipt/failure idempotency is authoritative. Triggers record the
-- financial event in the same transaction as the existing settlement RPC.
-- No provider secrets, webhook bodies, student names or payment tokens stored.
-- Rollback: remove the two triggers/functions; retain the ledger for audit.
begin;
create table public.payment_events (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,
 session_id text not null,
 order_id uuid not null,
 payment_id text not null,
 event_type text not null check(event_type in ('CAPTURED','FAILED')),
 recorded_at timestamptz not null default now(),
 unique(payment_id,event_type),
 foreign key(school_id,session_id,order_id) references public.razorpay_orders(school_id,session_id,id)
);
create index payment_events_school_time on public.payment_events(school_id,session_id,recorded_at desc);
alter table public.payment_events enable row level security;
revoke all on public.payment_events from public,anon,authenticated,service_role;
grant select on public.payment_events to authenticated,service_role;
create policy payment_events_read on public.payment_events for select to authenticated using (
 erp_private.context_ok(school_id,session_id) and
 exists(select 1 from public.razorpay_orders o where o.id=order_id)
);

create function erp_private.log_payment_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.razorpay_orders;
begin
 select * into o from public.razorpay_orders where id=new.order_id;
 insert into public.payment_events(school_id,session_id,order_id,payment_id,event_type)
 values(o.school_id,o.session_id,o.id,new.payment_id,case when tg_table_name='fee_payment_receipts' then 'CAPTURED' else 'FAILED' end)
 on conflict(payment_id,event_type) do nothing;
 return new;
end $$;
revoke all on function erp_private.log_payment_event() from public,anon,authenticated;
create trigger payment_receipt_event after insert on public.fee_payment_receipts for each row execute function erp_private.log_payment_event();
create trigger payment_failure_event after insert on public.razorpay_failure_events for each row execute function erp_private.log_payment_event();

-- Backfill the same event identities for existing history, without replaying
-- settlement, changing a balance, notifying a recipient or changing receipt data.
insert into public.payment_events(school_id,session_id,order_id,payment_id,event_type)
select school_id,session_id,order_id,payment_id,'CAPTURED' from public.fee_payment_receipts
on conflict(payment_id,event_type) do nothing;
insert into public.payment_events(school_id,session_id,order_id,payment_id,event_type)
select o.school_id,o.session_id,o.id,f.payment_id,'FAILED' from public.razorpay_failure_events f
join public.razorpay_orders o on o.id=f.order_id on conflict(payment_id,event_type) do nothing;

create function public.payment_reconciliation_report(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.profiles; result jsonb;
begin
 select * into a from public.profiles where id=auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL','ACCOUNTANT');
 if not found then raise exception 'Financial report access denied' using errcode='42501'; end if;
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid report limit' using errcode='22023'; end if;
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from (
  select o.id reference,o.fee_id,o.status,o.amount,o.created_at,
   case when o.status='paid' then 'PAID_WITHOUT_RECEIPT'
    when o.provider_order_id is null then 'UNBOUND_PROVIDER_ORDER'
    else 'PROVIDER_STATUS_REQUIRED' end issue
  from public.razorpay_orders o
  where o.school_id=a.school_id and o.session_id=a.session_id and (
   (o.status='paid' and not exists(select 1 from public.fee_payment_receipts r where r.order_id=o.id)) or
   (o.status in ('creating','created') and o.created_at<now()-interval '15 minutes'))
  order by o.created_at,o.id limit p_limit
 ) t;
 return result;
end $$;
revoke all on function public.payment_reconciliation_report(integer) from public,anon;
grant execute on function public.payment_reconciliation_report(integer) to authenticated;
commit;
