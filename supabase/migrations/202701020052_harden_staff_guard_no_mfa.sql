-- Migration 52: Harden erp_private.require_staff_aal2() without mandatory MFA.
-- Preserves active-account deactivation guard, valid aal1/aal2 claim check, and
-- principal_recovery_access() check on all guarded tables, while allowing password-only
-- (aal1) sessions for ADMIN and PRINCIPAL. Does NOT forge AAL2 claims.
-- Rollback: restore prior erp_private.require_staff_aal2() definition.

begin;

create or replace function erp_private.require_staff_aal2() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor public.profiles;
begin
  if auth.uid() is not null then
    select * into actor from public.profiles where id = auth.uid();
    if actor.role in ('ADMIN', 'PRINCIPAL') and (
      actor.deactivated_at is not null
      or coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'aal',
        nullif(current_setting('request.jwt.claim.aal', true), ''),
        ''
      ) not in ('aal1', 'aal2')
      or erp_private.principal_recovery_access() is distinct from true
    ) then
      raise exception 'School administration access denied' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function erp_private.require_staff_aal2() from public, anon, authenticated;

commit;
