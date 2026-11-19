-- Fee record payment integrity.
-- A fee record's paid amount must never exceed its total, and the total must
-- stay non-negative. This protects discount/scholarship edits made after a
-- partial payment (the total cannot drop below what is already paid) and any
-- other direct payload write, in both directions: payment capture RPCs that
-- would overshoot the total are rejected here too.
create or replace function erp_private.fee_record_totals_guard() returns trigger
language plpgsql as $$
declare v_paid bigint; v_total bigint;
begin
  v_paid := coalesce(nullif(new.payload->>'paidAmount','')::bigint, 0);
  v_total := coalesce(nullif(new.payload->>'totalFee','')::bigint, 0);
  if v_total < 0 then
    raise exception 'fee record total cannot be negative' using errcode='23514';
  end if;
  if v_paid > v_total then
    raise exception 'paid amount (% paise) exceeds the fee total (% paise); adjust payments before lowering the total', v_paid, v_total using errcode='23514';
  end if;
  return new;
end $$;

drop trigger if exists fee_records_totals_guard on public.fee_records;
create trigger fee_records_totals_guard before insert or update on public.fee_records
for each row execute function erp_private.fee_record_totals_guard();
