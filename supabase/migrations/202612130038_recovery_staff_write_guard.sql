begin;

-- Check the stored staff role before applying the MFA guard. A suspended Principal
-- deliberately fails staff() while recovery is active, but must still be denied
-- inside security-definer RPCs that can execute a protected table write.
create or replace function erp_private.require_staff_aal2() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 if auth.uid() is not null then
  select * into actor from public.profiles where id=auth.uid();
  if actor.role in ('ADMIN','PRINCIPAL') and (actor.deactivated_at is not null or erp_private.aal2() is distinct from true) then
   raise exception 'Two-step verification is required for this change' using errcode='42501';
  end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;

-- The shared staff RPC guard also applies to actions that do not write a table
-- with the staff MFA trigger (for example, audited catalog deletions).
create or replace function erp_private.admissions_actor() returns public.profiles
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.deactivated_at is not null or actor.role not in ('PRINCIPAL','ADMIN')
  or not erp_private.principal_recovery_access() then
  raise exception 'School administration access denied' using errcode='42501';
 end if;
 return actor;
end $$;

commit;
