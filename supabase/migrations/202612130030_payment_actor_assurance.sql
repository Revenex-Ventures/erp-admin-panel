-- Original caller authorization for service-mediated payment actions.
-- Apply with the compatible payment handler. Reads remain AAL1; operations that
-- can settle money require AAL2 for ADMIN/PRINCIPAL. Never accept assurance from
-- the HTTP body: only the handler's validated bearer token supplies it.
-- Rollback: stop the handler before restoring the old reservation grant.
begin;

create or replace function erp_private.aal2() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare claims text; a text;
begin
 claims := nullif(current_setting('request.jwt.claims',true),'');
 if claims is not null then
  begin a := claims::jsonb->>'aal'; exception when others then return false; end;
 else
  a := nullif(current_setting('request.jwt.claim.aal',true),'');
 end if;
 return coalesce(a='aal2',false);
end $$;

create function public.authorize_payment_actor(p_actor_id uuid,p_action text,p_aal text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare a public.profiles;
begin
 select * into a from public.profiles where id=p_actor_id and deactivated_at is null;
 if not found or p_action is null or p_action not in ('create','verify','status') then return false; end if;
 if a.role in ('ADMIN','PRINCIPAL') then return coalesce(p_aal='aal2',false); end if;
 return a.role in ('STUDENT','PARENT');
end $$;
revoke all on function public.authorize_payment_actor(uuid,text,text) from public,anon,authenticated;
grant execute on function public.authorize_payment_actor(uuid,text,text) to service_role;

-- Keep migration 26 transaction logic/signature intact, but prevent an older
-- server from bypassing the original actor's assurance through the old grant.
revoke execute on function public.reserve_razorpay_order(text,uuid,text) from service_role;
create function public.reserve_razorpay_order_authorized(p_fee_id text,p_actor_id uuid,p_key_id text,p_aal text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.authorize_payment_actor(p_actor_id,'create',p_aal) then
  raise exception 'Payment access denied or stronger verification required' using errcode='42501'; end if;
 return public.reserve_razorpay_order(p_fee_id,p_actor_id,p_key_id);
end $$;
revoke all on function public.reserve_razorpay_order_authorized(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_razorpay_order_authorized(text,uuid,text,text) to service_role;

commit;
