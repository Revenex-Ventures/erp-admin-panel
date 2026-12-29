-- Let a linked parent read the payment order behind their child's online
-- receipt. The existing receipt policy already depends on order visibility.
-- Keep all writes and financial settlement restricted to server-side paths.
begin;

drop policy payment_orders_read on public.razorpay_orders;
create policy payment_orders_read on public.razorpay_orders for select to authenticated using (
  erp_private.context_ok(school_id, session_id) and (
    payer_id = auth.uid()
    or erp_private.staff()
    or erp_private.has_role(array['ACCOUNTANT']::public.erp_role[])
    or exists (
      select 1 from public.fee_records f
      where f.id = fee_id and f.school_id = razorpay_orders.school_id
        and f.session_id = razorpay_orders.session_id
        and erp_private.own_student(f.student_id)
    )
  )
);

commit;
