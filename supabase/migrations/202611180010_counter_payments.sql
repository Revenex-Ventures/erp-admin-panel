-- Counter billing: staff-recorded offline fee payments (cash / cheque at the
-- school office). Feature decision recorded 2026-11-18 in the project
-- conversation (approval trail lives there, not in this file): add cash/cheque
-- payment recording to the admin panel. Online Razorpay receipts stay untouched.
--
-- PROVISIONAL business rules (awaiting owner confirmation):
-- * Cash credits the fee ledger immediately.
-- * A cheque is recorded as PENDING_CLEARANCE and does NOT reduce the student's
--   balance until staff mark it cleared; a bounced cheque never credits.
-- * Receipt numbers RCP-<session>-NNNN are per session; staff-only visibility.
begin;

-- 1. Guard refinement. 202611180009's protect_fee_payments() keyed on
-- auth.uid(), which is still the caller's JWT inside a security definer RPC,
-- so it would also reject this migration's own ledger updates. Key on the
-- actual executor instead: direct table writes by anon/authenticated stay
-- blocked (fee-structure edits from the panel), while reviewed definer
-- functions (owner) and the payment server (service_role) may write.
-- NOTE: security-sensitive local proposal, pending live-environment validation.
create or replace function erp_private.protect_fee_payments() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') and ((new.payload->>'paidAmount') is distinct from (old.payload->>'paidAmount')
  or (new.payload->'transactions') is distinct from (old.payload->'transactions')) then
  raise exception 'Verified payment fields change only through the payment server' using errcode='42501';
 end if;
 return new;
end $$;

-- 2. Offline receipts. One row per counter collection; every ledger change
-- happens in the same transaction as a receipt status change, never on its
-- own. client_request_id makes a retried submission return the original
-- receipt instead of double-recording.
create table public.offline_fee_receipts (
 id uuid primary key default gen_random_uuid(),
 school_id text not null, session_id text not null, fee_id text not null,
 receipt_no text not null,
 amount bigint not null check(amount>0),
 method text not null check(method in ('CASH','CHEQUE')),
 status text not null check(status in ('PENDING_CLEARANCE','CLEARED','BOUNCED')),
 cheque jsonb,
 note text not null default '',
 client_request_id uuid,
 received_by uuid not null,
 created_at timestamptz not null default now(),
 settled_at timestamptz,
 foreign key(school_id,session_id,fee_id) references public.fee_records(school_id,session_id,id),
 unique(school_id,session_id,receipt_no)
);
create unique index offline_receipt_idempotency on public.offline_fee_receipts(school_id,session_id,client_request_id)
 where client_request_id is not null;
alter table public.offline_fee_receipts enable row level security;
revoke all on public.offline_fee_receipts from anon,authenticated;
create policy offline_receipts_read on public.offline_fee_receipts for select to authenticated using (
 erp_private.context_ok(school_id,session_id) and erp_private.staff());
grant select on public.offline_fee_receipts to authenticated,service_role;

-- Per-school, per-session receipt serial. Advanced only inside the RPCs below.
create table public.offline_receipt_counters (
 school_id text not null, session_id text not null, last_no bigint not null default 0,
 primary key(school_id,session_id)
);
alter table public.offline_receipt_counters enable row level security;
revoke all on public.offline_receipt_counters from anon,authenticated;

-- 3. Record a counter payment. Staff (PRINCIPAL/ADMIN) only. Cash credits
-- immediately; cheques park at PENDING_CLEARANCE with no ledger change.
-- Concurrency: the fee row is locked FOR UPDATE before validation, and the
-- serial counter upsert takes its own row lock, so simultaneous recordings
-- serialize cleanly.
create function public.record_offline_payment(p_fee_id text,p_amount bigint,p_method text,
 p_cheque jsonb default null,p_note text default '',p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.profiles; f public.fee_records; prior public.offline_fee_receipts;
 total bigint; paid bigint; due bigint; n bigint; rno text; rid uuid; newpayload jsonb; st text;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Counter payment denied' using errcode='42501'; end if;
 if p_fee_id is null or length(p_fee_id)>120 or p_amount is null or p_amount not between 1 and 1000000000
  or p_method not in ('CASH','CHEQUE') or length(coalesce(p_note,''))>500
 then raise exception 'Invalid counter payment' using errcode='23514'; end if;
 if p_method='CHEQUE' and (p_cheque is null or jsonb_typeof(p_cheque) is distinct from 'object'
  or coalesce(p_cheque->>'number','') !~ '^[0-9]{6}$'
  or length(btrim(coalesce(p_cheque->>'bank',''))) not between 2 and 120
  or coalesce(p_cheque->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
 then raise exception 'Invalid cheque details' using errcode='23514'; end if;
 -- Idempotent retry: same client submission returns the original receipt.
 if p_client_id is not null then
  select * into prior from public.offline_fee_receipts
  where school_id=actor.school_id and session_id=actor.session_id and client_request_id=p_client_id;
  if found then
  select * into f from public.fee_records where id=prior.fee_id;
  return jsonb_build_object('receipt_no',prior.receipt_no,'amount',prior.amount,'method',prior.method,
   'status',prior.status,'fee_id',prior.fee_id,'student',f.payload->>'studentName',
   'paid',coalesce(nullif(f.payload->>'paidAmount','')::bigint,0),
   'balance',coalesce(nullif(f.payload->>'totalFee','')::bigint,0)-coalesce(nullif(f.payload->>'paidAmount','')::bigint,0),
   'duplicate',true);
  end if;
 end if;
 select * into f from public.fee_records where id=p_fee_id and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found then raise exception 'Fee record not found' using errcode='P0002'; end if;
 total=coalesce(nullif(f.payload->>'totalFee','')::bigint,0);
 paid=coalesce(nullif(f.payload->>'paidAmount','')::bigint,0);
 due=total-paid;
 if p_amount>due then raise exception 'Amount exceeds balance due' using errcode='23514'; end if;
 insert into public.offline_receipt_counters(school_id,session_id,last_no) values(actor.school_id,actor.session_id,1)
 on conflict(school_id,session_id) do update set last_no=offline_receipt_counters.last_no+1
 returning last_no into n;
 rno='RCP-'||actor.session_id||'-'||lpad(n::text,4,'0');
 st=case p_method when 'CASH' then 'CLEARED' else 'PENDING_CLEARANCE' end;
 insert into public.offline_fee_receipts(school_id,session_id,fee_id,receipt_no,amount,method,status,cheque,note,client_request_id,received_by,settled_at)
 values(actor.school_id,actor.session_id,f.id,rno,p_amount,p_method,st,
  case when p_method='CHEQUE' then p_cheque else null end,coalesce(btrim(p_note),''),p_client_id,actor.id,
  case when st='CLEARED' then now() else null end)
 returning id into rid;
 if st='CLEARED' then
  -- Same shape the Android app renders (FeePaymentTransaction in Models.kt,
  -- identical keys to settle_razorpay_payment in migration 6), so recorded
  -- counter payments appear on the student's fee ledger with no app change.
  newpayload=f.payload||jsonb_build_object('paidAmount',paid+p_amount,
   'status',case when total>0 and paid+p_amount>=total then 'PAID' else 'PARTIAL' end,
   'transactions',coalesce(f.payload->'transactions','[]'::jsonb)||jsonb_build_array(jsonb_build_object(
    'transactionId',rid::text,'receiptNo',rno,'amount',p_amount,'date',current_date::text,
    'method','Cash','status','SUCCESS',
    'feeHead',coalesce(f.payload->>'feeHead','Tuition & Activity Dues'),'sessionId',f.session_id)));
  update public.fee_records set payload=newpayload where id=f.id;
 end if;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'OFFLINE_PAYMENT_RECORDED','offline_fee_receipts',rid::text);
 return jsonb_build_object('receipt_no',rno,'amount',p_amount,'method',p_method,'status',st,'fee_id',f.id,
  'student',f.payload->>'studentName','paid',case when st='CLEARED' then paid+p_amount else paid end,
  'balance',case when st='CLEARED' then due-p_amount else due end,'duplicate',false);
end $$;
revoke all on function public.record_offline_payment(text,bigint,text,jsonb,text,uuid) from public,anon;
grant execute on function public.record_offline_payment(text,bigint,text,jsonb,text,uuid) to authenticated;

-- 4. Settle a pending cheque: CLEARED credits the ledger (same transaction
-- shape as cash), BOUNCED never does. One-way status transitions only, so a
-- double-click or retry cannot credit twice.
create function public.clear_offline_payment(p_receipt uuid,p_outcome text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; r public.offline_fee_receipts; f public.fee_records;
 total bigint; paid bigint; newpayload jsonb;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Settlement denied' using errcode='42501'; end if;
 if p_outcome not in ('CLEARED','BOUNCED') then raise exception 'Invalid settlement' using errcode='23514'; end if;
 select * into r from public.offline_fee_receipts where id=p_receipt and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found then raise exception 'Receipt not found' using errcode='P0002'; end if;
 if r.status<>'PENDING_CLEARANCE' then raise exception 'Receipt already settled' using errcode='23514'; end if;
 if p_outcome='CLEARED' then
  select * into f from public.fee_records where id=r.fee_id for update;
  total=coalesce(nullif(f.payload->>'totalFee','')::bigint,0);
  paid=coalesce(nullif(f.payload->>'paidAmount','')::bigint,0);
  if r.amount>total-paid then raise exception 'Balance changed; settle manually' using errcode='23514'; end if;
  newpayload=f.payload||jsonb_build_object('paidAmount',paid+r.amount,
   'status',case when total>0 and paid+r.amount>=total then 'PAID' else 'PARTIAL' end,
   'transactions',coalesce(f.payload->'transactions','[]'::jsonb)||jsonb_build_array(jsonb_build_object(
    'transactionId',r.id::text,'receiptNo',r.receipt_no,'amount',r.amount,'date',current_date::text,
    'method','Cheque','status','SUCCESS',
    'feeHead',coalesce(f.payload->>'feeHead','Tuition & Activity Dues'),'sessionId',f.session_id)));
  update public.fee_records set payload=newpayload where id=f.id;
 end if;
 update public.offline_fee_receipts set status=p_outcome, settled_at=now() where id=r.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'OFFLINE_PAYMENT_'||p_outcome,'offline_fee_receipts',r.id::text);
 return jsonb_build_object('receipt_no',r.receipt_no,'status',p_outcome);
end $$;
revoke all on function public.clear_offline_payment(uuid,text) from public,anon;
grant execute on function public.clear_offline_payment(uuid,text) to authenticated;
commit;
