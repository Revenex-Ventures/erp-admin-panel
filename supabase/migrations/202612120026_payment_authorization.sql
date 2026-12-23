begin;
-- Payment authorization and multi-school support (migration 26).
-- 1. ACCOUNTANT is read-only for money: it may no longer reserve (create) a
--    Razorpay order. Payers (the student or a linked parent) and PRINCIPAL/ADMIN
--    keep the existing behaviour. Accountant reads (fee_records, razorpay_orders,
--    receipts) are unchanged.
-- 2. The Android payment RPCs only accepted school 'revenex_demo' / session
--    'demo_2026'. That literal is replaced by an explicit per-school opt-in,
--    public.school_payment_settings, which only the service role (the operator)
--    can change. Razorpay stays TEST-only: key ids must still be rzp_test_*.
--    revenex_demo is opted in here so the hosted demo keeps working.
-- 3. Settlement and failure recording no longer check the tenant literal. An
--    order can only exist for an opted-in school (reserve checks it), and a
--    captured payment must still be recordable if a school is later opted out.
-- Function signatures are unchanged, so existing grants (service_role only) persist.
-- Rollback: re-run the bodies from 202610200006 / 202610200007 and drop the table.
-- No secrets in this file.

create table public.school_payment_settings (
 school_id text primary key references public.schools on delete cascade,
 online_test_payments boolean not null default false,
 note text not null default '' check (char_length(note) <= 300),
 updated_at timestamptz not null default now());
alter table public.school_payment_settings enable row level security;
revoke all on public.school_payment_settings from public, anon, authenticated;
grant select on public.school_payment_settings to authenticated;
grant all on public.school_payment_settings to service_role;
create policy school_payment_settings_read on public.school_payment_settings for select to authenticated
 using (erp_private.school_member(school_id)
  and erp_private.has_role(array['PRINCIPAL','ADMIN','ACCOUNTANT']::public.erp_role[]));

insert into public.school_payment_settings (school_id, online_test_payments, note)
select id, true, 'Hosted demo tenant (was hardcoded before migration 26)'
from public.schools where id = 'revenex_demo'
on conflict (school_id) do nothing;

create or replace function erp_private.online_test_payments(s text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select online_test_payments from public.school_payment_settings where school_id=s), false)
$$;
revoke all on function erp_private.online_test_payments(text) from public, anon, authenticated;

create or replace function public.reserve_razorpay_order(p_fee_id text,p_actor_id uuid,p_key_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f public.fee_records; o public.razorpay_orders; due bigint;
begin
 select * into f from public.fee_records where id=p_fee_id for update;
 if not found or not exists(
  select 1 from public.profiles p where p.id=p_actor_id and p.school_id=f.school_id and p.session_id=f.session_id
  and p.deactivated_at is null
  and (p.role in ('PRINCIPAL','ADMIN') or (p.role in ('STUDENT','PARENT') and exists(
   select 1 from public.students st where st.id=f.student_id and
   (st.profile_id=p.id or exists(select 1 from public.parent_student_links l where l.parent_id=p.id and l.student_id=st.id)))))
 ) then raise exception 'Fee access denied' using errcode='42501'; end if;
 if not erp_private.online_test_payments(f.school_id) then
  raise exception 'Online test payments are not enabled for this school' using errcode='23514'; end if;
 if p_key_id is null or p_key_id !~ '^rzp_test_[A-Za-z0-9]+$' then raise exception 'Test keys required' using errcode='23514'; end if;
 if coalesce(f.payload->>'totalFee','') !~ '^[0-9]+$' or coalesce(f.payload->>'paidAmount','') !~ '^[0-9]+$' then
  raise exception 'Invalid fee balance' using errcode='23514'; end if;
 due=(f.payload->>'totalFee')::bigint-(f.payload->>'paidAmount')::bigint;
 if due<100 or due>1000000000 then raise exception 'No payable test balance' using errcode='23514'; end if;
 select * into o from public.razorpay_orders where fee_id=f.id and status in ('creating','created');
 if found then
  if o.payer_id<>p_actor_id or o.amount<>due or o.key_id<>p_key_id then
   raise exception 'Pending order requires reconciliation' using errcode='23514'; end if;
  return to_jsonb(o)||jsonb_build_object('new_reservation',false);
 end if;
 insert into public.razorpay_orders(school_id,session_id,fee_id,payer_id,amount,key_id)
 values(f.school_id,f.session_id,f.id,p_actor_id,due,p_key_id) returning * into o;
 return to_jsonb(o)||jsonb_build_object('new_reservation',true);
end $$;

create or replace function public.record_razorpay_failure(p_reference uuid,p_payment_id text,p_amount bigint,p_currency text,p_status text,p_captured boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.razorpay_orders; inserted integer; student_name text;
begin
 select * into o from public.razorpay_orders where id=p_reference for update;
 if not found or o.provider_order_id is null or
 p_payment_id is null or p_payment_id !~ '^pay_[A-Za-z0-9]+$' or p_amount is distinct from o.amount or
 p_currency is distinct from 'INR' or p_status is distinct from 'failed' or p_captured is distinct from false
 then raise exception 'Invalid failure confirmation' using errcode='23514'; end if;
 if o.status='paid' then return false; end if;
 insert into public.razorpay_failure_events(payment_id,order_id) values(p_payment_id,o.id) on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return false; end if;
 select f.payload->>'studentName' into student_name from public.fee_records f where f.id=o.fee_id;
 insert into public.notifications(school_id,session_id,recipient_id,title,message,category)
 select p.school_id,p.session_id,p.id,'Test payment failed',coalesce(student_name,'Student')||' - Payment '||p_payment_id||'. Fee remains pending.','FEES'
 from public.profiles p where p.school_id=o.school_id and p.session_id=o.session_id and
 (p.role in ('PRINCIPAL','ADMIN','ACCOUNTANT') or p.id=o.payer_id or exists(select 1 from public.students st where st.id=(select student_id from public.fee_records where id=o.fee_id) and
 (st.profile_id=p.id or exists(select 1 from public.parent_student_links l where l.student_id=st.id and l.parent_id=p.id))));
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(o.school_id,o.session_id,o.payer_id,'RAZORPAY_TEST_FAILED','fee_records',o.fee_id);
 return true;
end $$;

create or replace function public.settle_razorpay_payment(p_reference uuid,p_payment_id text,p_amount bigint,p_currency text,p_status text,p_captured boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.razorpay_orders; f public.fee_records; r public.fee_payment_receipts; new_paid bigint; txn jsonb;
begin
 select * into o from public.razorpay_orders where id=p_reference for update;
 if not found or o.provider_order_id is null or p_payment_id is null or p_payment_id !~ '^pay_[A-Za-z0-9]+$' or p_amount is distinct from o.amount or
 p_currency is distinct from 'INR' or p_status is distinct from 'captured' or p_captured is distinct from true then
  raise exception 'Captured payment mismatch' using errcode='23514'; end if;
 select * into r from public.fee_payment_receipts where order_id=o.id;
 if found then
  if r.payment_id<>p_payment_id then raise exception 'Order already settled' using errcode='23514'; end if;
  return to_jsonb(r);
 end if;
 select * into f from public.fee_records where id=o.fee_id for update;
 new_paid=(f.payload->>'paidAmount')::bigint+o.amount;
 if new_paid>(f.payload->>'totalFee')::bigint then raise exception 'Balance changed; reconcile payment' using errcode='23514'; end if;
 insert into public.fee_payment_receipts(school_id,session_id,order_id,payment_id,receipt_no,amount)
 values(o.school_id,o.session_id,o.id,p_payment_id,'RZP-TEST-'||o.id::text,o.amount) returning * into r;
 txn=jsonb_build_object('transactionId',p_payment_id,'receiptNo',r.receipt_no,'amount',o.amount,
  'date',current_date::text,'method','Razorpay Test','status','SUCCESS','feeHead','School fees','sessionId',o.session_id);
 update public.fee_records set payload=payload||jsonb_build_object('paidAmount',new_paid,
  'status',case when new_paid=(payload->>'totalFee')::bigint then 'PAID' else 'PARTIAL' end,
  'lastPaymentDate',current_date::text,'transactions',jsonb_build_array(txn)||coalesce(payload->'transactions','[]'::jsonb)) where id=f.id;
 update public.razorpay_orders set status='paid' where id=o.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(o.school_id,o.session_id,o.payer_id,'RAZORPAY_TEST_CAPTURED','fee_records',f.id);
 insert into public.notifications(school_id,session_id,recipient_id,title,message,category)
 select p.school_id,p.session_id,p.id,'Test fee payment verified',coalesce(f.payload->>'studentName','Student')||' - Receipt '||r.receipt_no,'FEES'
 from public.profiles p where p.school_id=o.school_id and p.session_id=o.session_id and
 (p.role in ('PRINCIPAL','ADMIN','ACCOUNTANT') or p.id=o.payer_id or exists(select 1 from public.students st where st.id=f.student_id and
 (st.profile_id=p.id or exists(select 1 from public.parent_student_links l where l.student_id=st.id and l.parent_id=p.id))));
 return to_jsonb(r);
end $$;

commit;
