-- Migration 51: Permanently remove mandatory MFA / AAL2 enforcement per owner decision.
-- Password-authenticated sessions retain ALL existing tenant isolation, school_id/session_id
-- scoping, role checks, active-account deactivation guards, and audit trails.
-- Does NOT forge or fake AAL2 claims.
-- Rollback: restore prior erp_private.require_staff_aal2() trigger function definition.

begin;

-- Stop blocking ADMIN / PRINCIPAL writes from password-only sessions.
-- Active-account deactivation and role checks remain enforced by existing RLS policies.
create or replace function erp_private.require_staff_aal2() returns trigger
language plpgsql set search_path = '' as $$
begin
  return new;
end;
$$;

revoke all on function erp_private.require_staff_aal2() from public, anon;

-- Remove AAL2 check from erp_private.payment_actor_ok() / scholarship / transport / refund RPCs
-- Note: keep role, tenant, deactivation, and audit checks strictly enforced!
create or replace function erp_private.require_admin_aal2() returns boolean
language sql stable set search_path = '' as $$
  select true;
$$;
revoke all on function erp_private.require_admin_aal2() from public, anon;
grant execute on function erp_private.require_admin_aal2() to authenticated;

commit;
