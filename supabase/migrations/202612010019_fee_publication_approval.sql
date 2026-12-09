begin;
-- Fee publication approval (migration 19, ADR-5).
-- Publishing next-year fees creates real billing obligations. Until now the
-- only gate was a disabled button in the panel, so any PRINCIPAL/ADMIN could
-- call publish_fee_structure directly through PostgREST. This migration makes
-- the database enforce an explicit, time-boxed, single-use approval.
--
-- Model (decision 2026-12-09): any active PRINCIPAL/ADMIN may approve; an
-- approval is valid for 24 hours and is consumed by one publish call. A
-- publish that fails rolls back, and the approval stays unconsumed.
-- Additive: new table + two RPCs + a replacement wrapper. Rollback notes at
-- the bottom of the file.

create table public.fee_publication_approvals (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,
 session_id text not null,
 approved_by uuid not null,
 approved_at timestamptz not null default now(),
 expires_at timestamptz not null,
 note text not null default '' check (char_length(note) <= 500),
 consumed_at timestamptz,
 consumed_by uuid,
 revoked_at timestamptz,
 revoked_by uuid,
 foreign key (school_id, session_id) references public.academic_sessions(school_id, id),
 check (expires_at > approved_at)
);
create index fee_publication_approvals_open_idx
 on public.fee_publication_approvals (school_id, session_id, expires_at)
 where consumed_at is null and revoked_at is null;
alter table public.fee_publication_approvals enable row level security;
revoke all on public.fee_publication_approvals from anon, authenticated;
-- No policies: clients reach this table only through the functions below.
grant select on public.fee_publication_approvals to service_role;

-- 1. Approve publishing the drafts of a target session.
create function public.approve_fee_publication(p_session text, p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.profiles; drafts integer; ap public.fee_publication_approvals;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Approval denied' using errcode='42501'; end if;
 if p_session is null or not exists(select 1 from public.academic_sessions s where s.school_id=actor.school_id and s.id=p_session)
  then raise exception 'Unknown session' using errcode='23514'; end if;
 if char_length(coalesce(p_note,''))>500 then raise exception 'Note too long' using errcode='23514'; end if;
 select count(*) into drafts from public.fee_structure_drafts d
  where d.school_id=actor.school_id and d.session_id=p_session and d.status='DRAFT';
 if drafts=0 then raise exception 'There are no drafts to approve' using errcode='23514'; end if;
 -- One open approval per school and session: a new one replaces the old.
 update public.fee_publication_approvals set revoked_at=now(), revoked_by=actor.id
  where school_id=actor.school_id and session_id=p_session and consumed_at is null and revoked_at is null;
 insert into public.fee_publication_approvals(school_id,session_id,approved_by,expires_at,note)
 values(actor.school_id,p_session,actor.id,now()+interval '24 hours',coalesce(p_note,''))
 returning * into ap;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'FEE_PUBLICATION_APPROVED','fee_publication_approvals',ap.id::text);
 return jsonb_build_object('approval_id',ap.id,'session',p_session,'expires_at',ap.expires_at,'drafts',drafts);
end $$;
revoke all on function public.approve_fee_publication(text,text) from public,anon;
grant execute on function public.approve_fee_publication(text,text) to authenticated;

-- 2. Withdraw an open approval before it is used.
create function public.revoke_fee_publication(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; n integer;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Revoke denied' using errcode='42501'; end if;
 update public.fee_publication_approvals set revoked_at=now(), revoked_by=actor.id
  where school_id=actor.school_id and session_id=p_session and consumed_at is null and revoked_at is null;
 get diagnostics n = row_count;
 if n>0 then
  insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
  values(actor.school_id,actor.session_id,actor.id,'FEE_PUBLICATION_REVOKED','fee_publication_approvals',p_session);
 end if;
 return jsonb_build_object('revoked',n,'session',p_session);
end $$;
revoke all on function public.revoke_fee_publication(text) from public,anon;
grant execute on function public.revoke_fee_publication(text) to authenticated;

-- 3. Read the current approval state for the panel (no direct table access).
create function public.fee_publication_status(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; ap public.fee_publication_approvals; who text;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Status denied' using errcode='42501'; end if;
 select * into ap from public.fee_publication_approvals a
  where a.school_id=actor.school_id and a.session_id=p_session
   and a.consumed_at is null and a.revoked_at is null and a.expires_at>now()
  order by a.approved_at desc limit 1;
 if not found then return jsonb_build_object('approved',false,'session',p_session); end if;
 select p.name into who from public.profiles p where p.id=ap.approved_by;
 return jsonb_build_object('approved',true,'session',p_session,'approval_id',ap.id,
  'approved_at',ap.approved_at,'expires_at',ap.expires_at,'approved_by',coalesce(who,''),'note',ap.note);
end $$;
revoke all on function public.fee_publication_status(text) from public,anon;
grant execute on function public.fee_publication_status(text) to authenticated;

-- 4. Guarded publish. Replaces the migration-18 wrapper; the original body
--    stays in publish_fee_structure_unchecked, which no client can call.
create or replace function public.publish_fee_structure(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; ap public.fee_publication_approvals; result jsonb;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Publish denied' using errcode='42501'; end if;
 -- Lock the approval row so two concurrent calls cannot both use it.
 select * into ap from public.fee_publication_approvals a
  where a.school_id=actor.school_id and a.session_id=p_session
   and a.consumed_at is null and a.revoked_at is null and a.expires_at>now()
  order by a.approved_at desc limit 1 for update;
 if not found then
  raise exception 'Publishing needs a current approval for this session' using errcode='42501'; end if;
 result := public.publish_fee_structure_unchecked(p_session);
 update public.fee_publication_approvals set consumed_at=now(), consumed_by=actor.id where id=ap.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'FEE_PUBLICATION_CONSUMED','fee_publication_approvals',ap.id::text);
 return result || jsonb_build_object('approval_id',ap.id);
end $$;
revoke all on function public.publish_fee_structure(text) from public,anon;
grant execute on function public.publish_fee_structure(text) to authenticated;

-- Rollback notes: restore the migration-18 wrapper body for
-- publish_fee_structure, then drop approve_fee_publication, revoke_fee_publication,
-- fee_publication_status and table fee_publication_approvals. Approval rows
-- are audit evidence; export them before dropping.
commit;
