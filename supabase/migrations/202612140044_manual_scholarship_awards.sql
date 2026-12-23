begin;
-- Proposed configurable showcase procedure approved by the owner on 14 December.
-- Schools opt in explicitly. Office applications receive independent review.
-- Awarding applies a named concession and never transfers money.
create table public.scholarship_procedures (
 school_id text not null, session_id text not null, enabled boolean not null default false,
 configured_by uuid not null references public.profiles(id), configured_at timestamptz not null default now(),
 primary key(school_id,session_id),
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id)
);
create table public.scholarship_applications (
 id uuid primary key, school_id text not null, session_id text not null, fee_id text not null,
 name text not null check(length(name) between 3 and 120),
 amount bigint not null check(amount>0), reason text not null,
 status text not null default 'SUBMITTED' check(status in ('SUBMITTED','APPROVED','REJECTED','AWARDED')),
 requested_by uuid not null references public.profiles(id), reviewed_by uuid references public.profiles(id),
 requested_at timestamptz not null default now(), reviewed_at timestamptz, awarded_at timestamptz,
 check(reviewed_by is null or reviewed_by<>requested_by),
 foreign key(school_id,session_id,fee_id) references public.fee_records(school_id,session_id,id)
);
create index scholarship_application_scope on public.scholarship_applications(school_id,session_id,status);
alter table public.scholarship_procedures enable row level security;
alter table public.scholarship_applications enable row level security;
revoke all on public.scholarship_procedures,public.scholarship_applications from public,anon,authenticated;
grant select on public.scholarship_procedures,public.scholarship_applications to authenticated;
create policy scholarship_procedure_read on public.scholarship_procedures for select to authenticated
 using(erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy scholarship_application_read on public.scholarship_applications for select to authenticated
 using(erp_private.context_ok(school_id,session_id) and erp_private.staff());

create function public.configure_scholarship_procedure(p_enabled boolean,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then raise exception 'Verified administrator required' using errcode='42501'; end if;
 perform erp_private.need_reason(p_reason,'configure proposed scholarship procedure');
 if p_enabled is null then raise exception 'Explicit enabled state required' using errcode='22023'; end if;
 insert into public.scholarship_procedures(school_id,session_id,enabled,configured_by)
 values(actor.school_id,actor.session_id,p_enabled,actor.id)
 on conflict(school_id,session_id) do update set enabled=excluded.enabled,configured_by=excluded.configured_by,configured_at=now();
 perform erp_private.revise(actor,'scholarship_procedures',actor.session_id,'UPDATE',null,jsonb_build_object('enabled',p_enabled,'procedure','PROPOSED_MANUAL_INDEPENDENT_REVIEW'),p_reason);
end $$;

create function public.request_scholarship(p_request uuid,p_fee text,p_name text,p_amount bigint,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; fee public.fee_records; existing public.scholarship_applications;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then raise exception 'Verified administrator required' using errcode='42501'; end if;
 perform erp_private.need_reason(p_reason,'request scholarship');
 if p_request is null or p_name is null or length(btrim(p_name)) not between 3 and 120 or p_amount is null or p_amount<=0 then
  raise exception 'Valid request, scholarship name and amount required' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(hashtextextended(p_request::text,44));
 select * into existing from public.scholarship_applications where id=p_request;
 if found then
  if existing.school_id=actor.school_id and existing.session_id=actor.session_id and existing.requested_by=actor.id
   and existing.fee_id=p_fee and existing.name=btrim(p_name) and existing.amount=p_amount and existing.reason=p_reason then return existing.id; end if;
  raise exception 'Request identity already used' using errcode='23505';
 end if;
 if not exists(select 1 from public.scholarship_procedures where school_id=actor.school_id and session_id=actor.session_id and enabled) then
  raise exception 'Configure the proposed school procedure first' using errcode='42501'; end if;
 select * into fee from public.fee_records where id=p_fee and school_id=actor.school_id and session_id=actor.session_id;
 if not found then raise exception 'Fee outside school scope' using errcode='42501'; end if;
 insert into public.scholarship_applications(id,school_id,session_id,fee_id,name,amount,reason,requested_by)
 values(p_request,actor.school_id,actor.session_id,p_fee,btrim(p_name),p_amount,p_reason,actor.id);
 perform erp_private.revise(actor,'scholarship_applications',p_request::text,'CREATE',null,jsonb_build_object('status','SUBMITTED','amount',p_amount),p_reason);
 return p_request;
end $$;

create function public.review_scholarship(p_request uuid,p_approve boolean,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; application public.scholarship_applications; target text;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then raise exception 'Verified administrator required' using errcode='42501'; end if;
 perform erp_private.need_reason(p_reason,'review scholarship');
 select * into application from public.scholarship_applications where id=p_request and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found or application.requested_by=actor.id then raise exception 'Independent school reviewer required' using errcode='42501'; end if;
 if p_approve is null then raise exception 'Explicit review decision required' using errcode='22023'; end if;
 target:=case when p_approve then 'APPROVED' else 'REJECTED' end;
 if application.status=target and application.reviewed_by=actor.id then return; end if;
 if application.status<>'SUBMITTED' then raise exception 'Application already reviewed' using errcode='PT409'; end if;
 update public.scholarship_applications set status=target,reviewed_by=actor.id,reviewed_at=now() where id=p_request;
 perform erp_private.revise(actor,'scholarship_applications',p_request::text,'UPDATE',jsonb_build_object('status',application.status),jsonb_build_object('status',target),p_reason);
end $$;

create function public.award_scholarship(p_request uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; application public.scholarship_applications; fee public.fee_records; heads bigint; paid bigint; updated jsonb;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then raise exception 'Verified administrator required' using errcode='42501'; end if;
 perform erp_private.need_reason(p_reason,'award scholarship');
 select * into application from public.scholarship_applications where id=p_request and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found or application.requested_by=actor.id then raise exception 'Independent school award authority required' using errcode='42501'; end if;
 if application.status='AWARDED' then return; end if;
 if application.status<>'APPROVED' then raise exception 'Approved application required' using errcode='PT409'; end if;
 if not exists(select 1 from public.scholarship_procedures where school_id=actor.school_id and session_id=actor.session_id and enabled) then
  raise exception 'School procedure is disabled' using errcode='42501'; end if;
 select * into fee from public.fee_records where id=application.fee_id and school_id=actor.school_id and session_id=actor.session_id for update;
 if exists(select 1 from public.razorpay_orders where fee_id=fee.id and status in ('creating','created')) then
  raise exception 'Reconcile pending online payment before applying an award' using errcode='23514'; end if;
 -- Existing concessions require an explicit future combination policy.
 if coalesce((fee.payload->>'discountScholarship')::bigint,0)<>0 then
  raise exception 'Existing concession requires a separately reviewed combination decision' using errcode='23514'; end if;
 heads:=coalesce((fee.payload->>'tuitionFee')::bigint,0)+coalesce((fee.payload->>'examFee')::bigint,0)+coalesce((fee.payload->>'transportFee')::bigint,0)+coalesce((fee.payload->>'labLibraryFee')::bigint,0);
 paid:=coalesce((fee.payload->>'paidAmount')::bigint,0);
 if heads-application.amount<paid then raise exception 'Award cannot reduce billed fees below payments' using errcode='23514'; end if;
 updated:=fee.payload||jsonb_build_object('discountScholarship',application.amount,'scholarshipName',application.name,'totalFee',heads-application.amount,
  'status',case when paid>=heads-application.amount and heads-application.amount>0 then 'PAID' when paid>0 then 'PARTIAL' else 'PENDING' end);
 update public.fee_records set payload=updated where id=fee.id;
 update public.scholarship_applications set status='AWARDED',awarded_at=now() where id=p_request;
 perform erp_private.revise(actor,'scholarship_applications',p_request::text,'UPDATE',jsonb_build_object('status','APPROVED'),jsonb_build_object('status','AWARDED'),p_reason);
end $$;
revoke all on function public.configure_scholarship_procedure(boolean,text),public.request_scholarship(uuid,text,text,bigint,text),public.review_scholarship(uuid,boolean,text),public.award_scholarship(uuid,text) from public,anon;
grant execute on function public.configure_scholarship_procedure(boolean,text),public.request_scholarship(uuid,text,text,bigint,text),public.review_scholarship(uuid,boolean,text),public.award_scholarship(uuid,text) to authenticated;

-- Direct browser edits cannot bypass independent review once this school opts in.
create function erp_private.scholarship_concession_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if current_user='authenticated' and exists(select 1 from public.scholarship_procedures
  where school_id=new.school_id and session_id=new.session_id and enabled) then
  if (tg_op='INSERT' and coalesce((new.payload->>'discountScholarship')::bigint,0)>0) or
   (tg_op='UPDATE' and (new.payload->'discountScholarship' is distinct from old.payload->'discountScholarship'
    or new.payload->'scholarshipName' is distinct from old.payload->'scholarshipName')) then
   raise exception 'Use the independently reviewed scholarship award workflow' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
revoke all on function erp_private.scholarship_concession_guard() from public,anon,authenticated;
create trigger scholarship_concession_guard before insert or update of payload on public.fee_records
 for each row execute function erp_private.scholarship_concession_guard();
commit;
