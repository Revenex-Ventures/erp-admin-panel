-- Inspect a refund without claiming it for submission.
begin;

create function public.lookup_fee_refund(p_refund_id uuid, p_actor_id uuid, p_aal text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 result jsonb;
begin
 if p_aal is distinct from 'aal2' then
  raise exception 'Verified administrator required' using errcode='42501';
 end if;
 select to_jsonb(f) || jsonb_build_object('payment_id',r.payment_id,'key_id',o.key_id)
 into result
 from public.fee_refunds f
 join public.profiles a on a.id=p_actor_id and a.school_id=f.school_id and a.session_id=f.session_id
 join public.fee_payment_receipts r on r.id=f.receipt_id
 join public.razorpay_orders o on o.id=r.order_id
 where f.id=p_refund_id and a.deactivated_at is null and a.role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Refund access denied' using errcode='42501'; end if;
 return result;
end $$;

revoke all on function public.lookup_fee_refund(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.lookup_fee_refund(uuid,uuid,text) to service_role;
commit;
