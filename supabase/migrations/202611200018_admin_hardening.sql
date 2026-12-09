begin;
-- Admin hardening (migration 18).
-- Migrations 0010/0011 added security-definer RPCs that read public.profiles
-- directly and never consulted deactivated_at. A deactivated administrator's
-- already-issued token could therefore still collect counter payments, adjust
-- fee drafts or publish fee obligations. This migration wraps each of those
-- RPCs in an active-profile guard without changing their bodies.
-- It also aliases review_leave to the Android decide_leave so one decision
-- writes exactly one audit row. No secrets in this file.

-- 1. Counter-payment and fee-draft functions: rename the unchecked bodies,
--    strip caller access, then expose guarded wrappers under the old names.
alter function public.record_offline_payment(text,bigint,text,jsonb,text,uuid)
 rename to record_offline_payment_unchecked;
revoke all on function public.record_offline_payment_unchecked(text,bigint,text,jsonb,text,uuid)
 from public,anon,authenticated;

create function public.record_offline_payment(p_fee_id text,p_amount bigint,p_method text,
 p_cheque jsonb default null,p_note text default '',p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Counter payment denied' using errcode='42501'; end if;
 return public.record_offline_payment_unchecked(p_fee_id,p_amount,p_method,p_cheque,p_note,p_client_id);
end $$;
revoke all on function public.record_offline_payment(text,bigint,text,jsonb,text,uuid) from public,anon;
grant execute on function public.record_offline_payment(text,bigint,text,jsonb,text,uuid) to authenticated;

alter function public.clear_offline_payment(uuid,text) rename to clear_offline_payment_unchecked;
revoke all on function public.clear_offline_payment_unchecked(uuid,text) from public,anon,authenticated;

create function public.clear_offline_payment(p_receipt uuid,p_outcome text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Settlement denied' using errcode='42501'; end if;
 return public.clear_offline_payment_unchecked(p_receipt,p_outcome);
end $$;
revoke all on function public.clear_offline_payment(uuid,text) from public,anon;
grant execute on function public.clear_offline_payment(uuid,text) to authenticated;

alter function public.copy_fee_structure(text) rename to copy_fee_structure_unchecked;
revoke all on function public.copy_fee_structure_unchecked(text) from public,anon,authenticated;

create function public.copy_fee_structure(p_target_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Copy denied' using errcode='42501'; end if;
 return public.copy_fee_structure_unchecked(p_target_session);
end $$;
revoke all on function public.copy_fee_structure(text) from public,anon;
grant execute on function public.copy_fee_structure(text) to authenticated;

alter function public.list_fee_drafts(text) rename to list_fee_drafts_unchecked;
revoke all on function public.list_fee_drafts_unchecked(text) from public,anon,authenticated;

create function public.list_fee_drafts(p_session text) returns setof public.fee_structure_drafts
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Draft read denied' using errcode='42501'; end if;
 return query select * from public.list_fee_drafts_unchecked(p_session);
end $$;
revoke all on function public.list_fee_drafts(text) from public,anon;
grant execute on function public.list_fee_drafts(text) to authenticated;

alter function public.adjust_fee_draft(uuid,jsonb) rename to adjust_fee_draft_unchecked;
revoke all on function public.adjust_fee_draft_unchecked(uuid,jsonb) from public,anon,authenticated;

create function public.adjust_fee_draft(p_draft uuid,p_patch jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Adjust denied' using errcode='42501'; end if;
 perform public.adjust_fee_draft_unchecked(p_draft,p_patch);
end $$;
revoke all on function public.adjust_fee_draft(uuid,jsonb) from public,anon;
grant execute on function public.adjust_fee_draft(uuid,jsonb) to authenticated;

alter function public.fee_draft_preview(text) rename to fee_draft_preview_unchecked;
revoke all on function public.fee_draft_preview_unchecked(text) from public,anon,authenticated;

create function public.fee_draft_preview(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Preview denied' using errcode='42501'; end if;
 return public.fee_draft_preview_unchecked(p_session);
end $$;
revoke all on function public.fee_draft_preview(text) from public,anon;
grant execute on function public.fee_draft_preview(text) to authenticated;

alter function public.publish_fee_structure(text) rename to publish_fee_structure_unchecked;
revoke all on function public.publish_fee_structure_unchecked(text) from public,anon,authenticated;

create function public.publish_fee_structure(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Publish denied' using errcode='42501'; end if;
 return public.publish_fee_structure_unchecked(p_session);
end $$;
revoke all on function public.publish_fee_structure(text) from public,anon;
grant execute on function public.publish_fee_structure(text) to authenticated;

-- 2. One leave decision, one audit row. Keep review_leave callable for older
--    panel builds but route it through decide_leave, which relies on the
--    leave_identity trigger (and therefore the deactivation-aware staff()
--    helper) instead of writing its own audit entry.
create or replace function public.review_leave(p_leave text,p_status text,p_remark text default '')
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.decide_leave(p_leave,p_status,p_remark);
end $$;
revoke all on function public.review_leave(text,text,text) from public,anon;
grant execute on function public.review_leave(text,text,text) to authenticated;

commit;
