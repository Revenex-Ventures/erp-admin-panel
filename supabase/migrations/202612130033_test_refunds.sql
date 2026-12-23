-- TEST-only partial/full refunds. Explicit request and a different active
-- administrator's AAL2 approval precede any provider call. A refund reverses
-- payment credit; it does not waive the fee. Fee concessions remain separate.
-- Provider-confirmed processing updates the fee and audit atomically.
-- Rollback: stop refund handler first; never delete financial history.
begin;
create table public.fee_refunds (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,session_id text not null,
 receipt_id uuid not null references public.fee_payment_receipts(id),
 requested_by uuid not null references public.profiles(id),
 approved_by uuid references public.profiles(id),
 client_request_id uuid not null,
 amount bigint not null check(amount between 1 and 1000000000),
 reason text not null check(char_length(reason) between 5 and 300),
 status text not null default 'REQUESTED' check(status in ('REQUESTED','APPROVED','REJECTED','SUBMITTING','PENDING','PROCESSED','FAILED')),
 provider_refund_id text unique check(provider_refund_id ~ '^rfnd_[A-Za-z0-9]+$'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 processed_at timestamptz,
 unique(school_id,client_request_id),
 check(approved_by is null or approved_by<>requested_by),
 foreign key(school_id,session_id,requested_by) references public.profiles(school_id,session_id,id)
);
create index fee_refunds_receipt on public.fee_refunds(receipt_id,status);
create index fee_refunds_tenant on public.fee_refunds(school_id,session_id,created_at desc);
alter table public.fee_refunds enable row level security;
revoke all on public.fee_refunds from public,anon,authenticated,service_role;
grant select on public.fee_refunds to authenticated,service_role;
create policy fee_refunds_read on public.fee_refunds for select to authenticated using(
 erp_private.context_ok(school_id,session_id) and exists(select 1 from public.fee_payment_receipts r where r.id=receipt_id));

create function public.request_fee_refund(p_receipt_id uuid,p_amount bigint,p_reason text,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; r public.fee_payment_receipts; f public.fee_refunds; held bigint;
begin
 select * into a from public.profiles where id=auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found or not erp_private.aal2() then raise exception 'Verified administrator required' using errcode='42501'; end if;
 if p_amount is null or p_amount<1 or p_request_id is null or char_length(btrim(coalesce(p_reason,''))) not between 5 and 300 then
  raise exception 'Invalid refund request' using errcode='22023'; end if;
 select * into r from public.fee_payment_receipts where id=p_receipt_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Receipt access denied' using errcode='42501'; end if;
 select * into f from public.fee_refunds where school_id=a.school_id and client_request_id=p_request_id;
 if found then
  if f.receipt_id<>r.id or f.amount<>p_amount or f.requested_by<>a.id or f.reason<>btrim(p_reason) then
   raise exception 'Refund idempotency conflict' using errcode='23514'; end if;
  return to_jsonb(f);
 end if;
 select coalesce(sum(amount),0) into held from public.fee_refunds where receipt_id=r.id and status not in ('FAILED','REJECTED');
 if held+p_amount>r.amount then raise exception 'Refund exceeds captured balance' using errcode='23514'; end if;
 insert into public.fee_refunds(school_id,session_id,receipt_id,requested_by,client_request_id,amount,reason)
 values(a.school_id,a.session_id,r.id,a.id,p_request_id,p_amount,btrim(p_reason)) returning * into f;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(a.school_id,a.session_id,a.id,'REFUND_REQUESTED','fee_refunds',f.id::text);
 return to_jsonb(f);
end $$;

create function public.review_fee_refund(p_refund_id uuid,p_approve boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; f public.fee_refunds;
begin
 select * into a from public.profiles where id=auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found or not erp_private.aal2() then raise exception 'Verified administrator required' using errcode='42501'; end if;
 select * into f from public.fee_refunds where id=p_refund_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found or f.requested_by=a.id then raise exception 'Independent refund approver required' using errcode='42501'; end if;
 if p_approve is null then raise exception 'Invalid decision' using errcode='22023'; end if;
 if f.approved_by=a.id and f.status=(case when p_approve then 'APPROVED' else 'REJECTED' end) then return to_jsonb(f); end if;
 if f.status<>'REQUESTED' then raise exception 'Refund already reviewed' using errcode='23514'; end if;
 update public.fee_refunds set status=case when p_approve then 'APPROVED' else 'REJECTED' end,approved_by=a.id,updated_at=now()
 where id=f.id returning * into f;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(a.school_id,a.session_id,a.id,'REFUND_'||f.status,'fee_refunds',f.id::text);
 return to_jsonb(f);
end $$;
revoke all on function public.request_fee_refund(uuid,bigint,text,uuid),public.review_fee_refund(uuid,boolean) from public,anon;
grant execute on function public.request_fee_refund(uuid,bigint,text,uuid),public.review_fee_refund(uuid,boolean) to authenticated;

create function public.claim_fee_refund(p_refund_id uuid,p_actor_id uuid,p_aal text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; f public.fee_refunds; r public.fee_payment_receipts; o public.razorpay_orders;
begin
 select * into a from public.profiles where id=p_actor_id and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found or p_aal is distinct from 'aal2' then raise exception 'Verified administrator required' using errcode='42501'; end if;
 select * into f from public.fee_refunds where id=p_refund_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Refund access denied' using errcode='42501'; end if;
 if f.status not in ('APPROVED','SUBMITTING','PENDING','PROCESSED','FAILED') then raise exception 'Refund approval required' using errcode='23514'; end if;
 if not exists(select 1 from public.profiles where id=f.approved_by and school_id=f.school_id and session_id=f.session_id and deactivated_at is null and role in ('ADMIN','PRINCIPAL')) then
  raise exception 'Active refund approval required' using errcode='42501'; end if;
 select * into r from public.fee_payment_receipts where id=f.receipt_id;
 select * into o from public.razorpay_orders where id=r.order_id;
 if o.key_id !~ '^rzp_test_[A-Za-z0-9]+$' then raise exception 'TEST payments required' using errcode='23514'; end if;
 if f.status='APPROVED' then update public.fee_refunds set status='SUBMITTING',updated_at=now() where id=f.id returning * into f; end if;
 return to_jsonb(f)||jsonb_build_object('payment_id',r.payment_id,'key_id',o.key_id);
end $$;

create function public.record_fee_refund(p_refund_id uuid,p_provider_id text,p_payment_id text,p_amount bigint,p_currency text,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f public.fee_refunds; r public.fee_payment_receipts; o public.razorpay_orders; fee public.fee_records; net bigint; txn jsonb;
begin
 select * into f from public.fee_refunds where id=p_refund_id for update;
 if not found or f.status not in ('SUBMITTING','PENDING','PROCESSED','FAILED') then raise exception 'Refund was not submitted' using errcode='23514'; end if;
 select * into r from public.fee_payment_receipts where id=f.receipt_id;
 if p_provider_id is null or p_provider_id !~ '^rfnd_[A-Za-z0-9]+$' or p_payment_id is distinct from r.payment_id or p_amount is distinct from f.amount
  or p_currency is distinct from 'INR' or p_status is null or p_status not in ('pending','processed','failed')
  or (f.provider_refund_id is not null and f.provider_refund_id<>p_provider_id) then
  raise exception 'Provider refund mismatch' using errcode='23514'; end if;
 if f.status='PROCESSED' then return to_jsonb(f); end if;
 -- A provider's FAILED state is final; no retry creates a new refund under
 -- this reference. A new request/approval is required after confirmed failure.
 if f.status='FAILED' then return to_jsonb(f); end if;
 if f.status=upper(p_status) and f.provider_refund_id=p_provider_id then return to_jsonb(f); end if;
 if p_status='processed' then
  select * into o from public.razorpay_orders where id=r.order_id;
  select * into fee from public.fee_records where id=o.fee_id for update;
  net=(fee.payload->>'paidAmount')::bigint-f.amount;
  if net<0 then raise exception 'Refund requires balance reconciliation' using errcode='23514'; end if;
  txn=jsonb_build_object('transactionId',p_provider_id,'amount',-f.amount,'date',current_date::text,
   'method','Razorpay Test Refund','status','REFUNDED','receiptNo','RZP-REFUND-'||f.id::text,'sessionId',f.session_id);
  update public.fee_records set payload=payload||jsonb_build_object('paidAmount',net,
   'status',case when net=0 then 'PENDING' when net=(payload->>'totalFee')::bigint then 'PAID' else 'PARTIAL' end,
   'transactions',jsonb_build_array(txn)||coalesce(payload->'transactions','[]'::jsonb)) where id=fee.id;
 end if;
 update public.fee_refunds set provider_refund_id=p_provider_id,status=upper(p_status),updated_at=now(),
  processed_at=case when p_status='processed' then now() else null end where id=f.id returning * into f;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(f.school_id,f.session_id,f.approved_by,'REFUND_'||f.status,'fee_refunds',f.id::text);
 return to_jsonb(f);
end $$;
revoke all on function public.claim_fee_refund(uuid,uuid,text),public.record_fee_refund(uuid,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.claim_fee_refund(uuid,uuid,text),public.record_fee_refund(uuid,text,text,bigint,text,text) to service_role;
commit;
