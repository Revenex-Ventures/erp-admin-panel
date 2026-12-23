-- Session dates affect school operations and must use the same assurance level
-- as the other staff settings. Preserve the existing scope and audit policy.
begin;

create trigger require_staff_aal2
before update of starts_on, ends_on on public.academic_sessions
for each row execute function erp_private.require_staff_aal2();

commit;
