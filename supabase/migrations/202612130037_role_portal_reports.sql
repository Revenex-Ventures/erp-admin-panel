begin;

-- Report through the same row policies as the ledger and receipt screens.
-- No accountant write grant or new payment authority is introduced.
create or replace function public.fee_totals() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not erp_private.has_role(array['ADMIN','PRINCIPAL','ACCOUNTANT']::public.erp_role[]) then
  raise exception 'Financial report access denied' using errcode='42501';
 end if;
 return (select jsonb_build_object('billed',coalesce(sum((payload->>'totalFee')::bigint),0),
  'collected',coalesce(sum((payload->>'paidAmount')::bigint),0),'records',count(*)) from public.fee_records);
end $$;

create or replace function public.receipt_totals() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not erp_private.has_role(array['ADMIN','PRINCIPAL','ACCOUNTANT']::public.erp_role[]) then
  raise exception 'Financial report access denied' using errcode='42501';
 end if;
 return (select jsonb_build_object('amount',coalesce(sum(amount),0),'count',count(*)) from public.fee_payment_receipts);
end $$;

-- Newly used by web portal views. Only RLS-authorized insert and update hints are
-- consumed by the clients. Deletions are reconciled via their normal API queries.
do $$
declare name text;
begin
 foreach name in array array['parent_student_links','fee_payment_receipts','study_materials'] loop
  if not exists (
   select 1 from pg_publication_tables
   where pubname='supabase_realtime' and schemaname='public' and tablename=name
  ) then
   execute format('alter publication supabase_realtime add table public.%I',name);
  end if;
 end loop;
end $$;

commit;
