begin;
-- Expense: staff-recorded school spending (supplies, repairs and similar).
-- Feature decision recorded 2026-11-18 in the project conversation (approval
-- trail lives there, not in this file). Bookkeeping only: a row here never
-- moves money, pays anyone, or touches fee ledgers; online Razorpay receipts
-- stay untouched. Amounts are paise, same convention as fee_records.

create table public.expenses (
 id text primary key,
 school_id text not null, session_id text not null,
 payload jsonb not null,
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id)
);
create index expenses_school_id_session_id_idx on public.expenses(school_id,session_id);
alter table public.expenses enable row level security;
revoke all on public.expenses from anon,authenticated;

-- Staff of the school/session read and manage their own expenses; nobody else
-- sees them. Same tenant boundary and staff definition as migration 9.
create policy expenses_read on public.expenses for select to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy expenses_staff_insert on public.expenses for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy expenses_staff_update on public.expenses for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy expenses_staff_delete on public.expenses for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());
grant select, insert, update, delete on public.expenses to authenticated;

-- Same audit shape as every other managed table (capture_change from migration 2).
create trigger audit_expenses after insert or update on public.expenses
 for each row execute function erp_private.capture_change();
commit;
