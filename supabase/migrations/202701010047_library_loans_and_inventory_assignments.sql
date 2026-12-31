-- Migration 47: Library issue/return loans and Inventory asset assignments.
-- Additive only. Uses existing erp_private.admissions_actor() (tenant + active + AAL2 + ADMIN/PRINCIPAL)
-- and erp_private.revise() audit trail. Never modifies production tables' existing columns.
-- Rollback: drop RPCs then drop public.library_loans and public.inventory_assignments (after archiving data).

begin;

create table if not exists public.library_loans (
  id uuid primary key default gen_random_uuid(),
  school_id text not null,
  session_id text not null,
  book_id text not null,
  student_id text,
  borrower_name text not null check (length(btrim(borrower_name)) between 2 and 120),
  issued_at timestamptz not null default now(),
  due_date date,
  returned_at timestamptz,
  status text not null default 'ISSUED' check (status in ('ISSUED', 'RETURNED')),
  note text not null default '' check (length(note) <= 500),
  issued_by uuid not null references auth.users(id),
  returned_by uuid references auth.users(id)
);

create index if not exists idx_library_loans_scope_book
  on public.library_loans (school_id, session_id, book_id, status);

alter table public.library_loans enable row level security;
revoke all on public.library_loans from public, anon, authenticated;
grant select on public.library_loans to authenticated;

drop policy if exists library_loans_staff_read on public.library_loans;
create policy library_loans_staff_read on public.library_loans
  for select to authenticated
  using (
    erp_private.context_ok(school_id, session_id)
    and (erp_private.staff() or erp_private.has_role(array['LIBRARIAN', 'TEACHER', 'CLASS_TEACHER']::public.erp_role[]))
  );

create table if not exists public.inventory_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id text not null,
  session_id text not null,
  asset_id text not null,
  assignee_name text not null check (length(btrim(assignee_name)) between 2 and 120),
  assignee_role text not null default 'STAFF' check (assignee_role in ('STAFF', 'DEPARTMENT', 'CLASSROOM', 'STUDENT')),
  location text not null default '' check (length(location) <= 80),
  quantity integer not null check (quantity between 1 and 1000000),
  assigned_at timestamptz not null default now(),
  returned_at timestamptz,
  status text not null default 'ASSIGNED' check (status in ('ASSIGNED', 'RETURNED')),
  note text not null default '' check (length(note) <= 500),
  assigned_by uuid not null references auth.users(id),
  returned_by uuid references auth.users(id)
);

create index if not exists idx_inventory_assignments_scope_asset
  on public.inventory_assignments (school_id, session_id, asset_id, status);

alter table public.inventory_assignments enable row level security;
revoke all on public.inventory_assignments from public, anon, authenticated;
grant select on public.inventory_assignments to authenticated;

drop policy if exists inventory_assignments_staff_read on public.inventory_assignments;
create policy inventory_assignments_staff_read on public.inventory_assignments
  for select to authenticated
  using (
    erp_private.context_ok(school_id, session_id)
    and erp_private.staff()
  );

create or replace function public.issue_library_book(
  p_book_id text,
  p_borrower_name text,
  p_student_id text default null,
  p_due_date date default null,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.profiles;
  book_payload jsonb;
  avail bigint;
  total bigint;
  issued bigint;
  new_payload jsonb;
  borrower text;
  clean_note text;
  loan public.library_loans;
begin
  a := erp_private.admissions_actor();
  borrower := btrim(coalesce(p_borrower_name, ''));
  if length(borrower) < 2 or length(borrower) > 120 then
    raise exception 'Borrower name must be 2 to 120 characters' using errcode = '23514';
  end if;
  clean_note := left(btrim(coalesce(p_note, '')), 500);

  if p_student_id is not null and btrim(p_student_id) <> '' then
    if not exists (
      select 1 from public.students s
      where s.id = p_student_id and s.school_id = a.school_id and s.session_id = a.session_id
    ) then
      raise exception 'Student not found in current school session' using errcode = 'P0002';
    end if;
  end if;

  select b.payload into book_payload
  from public.library_books b
  where b.id = p_book_id and b.school_id = a.school_id and b.session_id = a.session_id
  for update;

  if book_payload is null then
    raise exception 'Book not found' using errcode = 'P0002';
  end if;

  total := coalesce((book_payload->>'totalCopies')::bigint, 0);
  avail := coalesce((book_payload->>'availableCopies')::bigint, 0);
  issued := coalesce((book_payload->>'issuedCount')::bigint, 0);

  if avail <= 0 then
    raise exception 'No copies are currently available to issue' using errcode = '23514';
  end if;

  new_payload := book_payload || jsonb_build_object(
    'availableCopies', avail - 1,
    'issuedCount', issued + 1
  );

  update public.library_books
  set payload = new_payload
  where id = p_book_id and school_id = a.school_id and session_id = a.session_id;

  insert into public.library_loans (
    school_id, session_id, book_id, student_id, borrower_name, due_date, note, issued_by
  ) values (
    a.school_id, a.session_id, p_book_id, nullif(btrim(coalesce(p_student_id, '')), ''), borrower, p_due_date, clean_note, a.id
  ) returning * into loan;

  perform erp_private.revise(a, 'library_books', p_book_id, 'UPDATE', book_payload, new_payload, 'Issued copy to ' || borrower);
  return to_jsonb(loan);
end $$;

create or replace function public.return_library_book(
  p_loan_id uuid,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.profiles;
  loan public.library_loans;
  book_payload jsonb;
  avail bigint;
  total bigint;
  new_payload jsonb;
  clean_note text;
begin
  a := erp_private.admissions_actor();
  clean_note := left(btrim(coalesce(p_note, '')), 500);

  select * into loan
  from public.library_loans
  where id = p_loan_id and school_id = a.school_id and session_id = a.session_id
  for update;

  if not found then
    raise exception 'Loan record not found' using errcode = 'P0002';
  end if;
  if loan.status <> 'ISSUED' then
    raise exception 'This loan has already been returned' using errcode = '23514';
  end if;

  select b.payload into book_payload
  from public.library_books b
  where b.id = loan.book_id and b.school_id = a.school_id and b.session_id = a.session_id
  for update;

  if book_payload is null then
    raise exception 'Book not found' using errcode = 'P0002';
  end if;

  total := coalesce((book_payload->>'totalCopies')::bigint, 0);
  avail := coalesce((book_payload->>'availableCopies')::bigint, 0);

  new_payload := book_payload || jsonb_build_object(
    'availableCopies', least(total, avail + 1)
  );

  update public.library_books
  set payload = new_payload
  where id = loan.book_id and school_id = a.school_id and session_id = a.session_id;

  update public.library_loans
  set status = 'RETURNED', returned_at = now(), returned_by = a.id,
      note = case when clean_note <> '' then clean_note else note end
  where id = p_loan_id
  returning * into loan;

  perform erp_private.revise(a, 'library_books', loan.book_id, 'UPDATE', book_payload, new_payload, 'Returned copy from ' || loan.borrower_name);
  return to_jsonb(loan);
end $$;

create or replace function public.assign_inventory_asset(
  p_asset_id text,
  p_assignee_name text,
  p_assignee_role text default 'STAFF',
  p_location text default '',
  p_quantity integer default 1,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.profiles;
  asset_payload jsonb;
  total_qty bigint;
  already_assigned bigint;
  assignee text;
  clean_role text;
  clean_loc text;
  clean_note text;
  row_out public.inventory_assignments;
begin
  a := erp_private.admissions_actor();
  assignee := btrim(coalesce(p_assignee_name, ''));
  if length(assignee) < 2 or length(assignee) > 120 then
    raise exception 'Assignee name must be 2 to 120 characters' using errcode = '23514';
  end if;
  clean_role := upper(btrim(coalesce(p_assignee_role, 'STAFF')));
  if clean_role not in ('STAFF', 'DEPARTMENT', 'CLASSROOM', 'STUDENT') then
    raise exception 'Unknown assignee role' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Assigned quantity must be at least 1' using errcode = '23514';
  end if;
  clean_loc := left(btrim(coalesce(p_location, '')), 80);
  clean_note := left(btrim(coalesce(p_note, '')), 500);

  select i.payload into asset_payload
  from public.inventory i
  where i.id = p_asset_id and i.school_id = a.school_id and i.session_id = a.session_id
  for update;

  if asset_payload is null then
    raise exception 'Asset not found' using errcode = 'P0002';
  end if;

  total_qty := coalesce((asset_payload->>'quantity')::bigint, 0);
  select coalesce(sum(ia.quantity), 0) into already_assigned
  from public.inventory_assignments ia
  where ia.asset_id = p_asset_id and ia.school_id = a.school_id and ia.session_id = a.session_id and ia.status = 'ASSIGNED';

  if already_assigned + p_quantity > total_qty then
    raise exception 'Not enough unassigned quantity (available: %)', greatest(0, total_qty - already_assigned) using errcode = '23514';
  end if;

  insert into public.inventory_assignments (
    school_id, session_id, asset_id, assignee_name, assignee_role, location, quantity, note, assigned_by
  ) values (
    a.school_id, a.session_id, p_asset_id, assignee, clean_role, clean_loc, p_quantity, clean_note, a.id
  ) returning * into row_out;

  perform erp_private.revise(a, 'inventory', p_asset_id, 'UPDATE', asset_payload, asset_payload, 'Assigned ' || p_quantity || ' unit(s) to ' || assignee);
  return to_jsonb(row_out);
end $$;

create or replace function public.return_inventory_asset(
  p_assignment_id uuid,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.profiles;
  row_out public.inventory_assignments;
  clean_note text;
begin
  a := erp_private.admissions_actor();
  clean_note := left(btrim(coalesce(p_note, '')), 500);

  select * into row_out
  from public.inventory_assignments
  where id = p_assignment_id and school_id = a.school_id and session_id = a.session_id
  for update;

  if not found then
    raise exception 'Assignment record not found' using errcode = 'P0002';
  end if;
  if row_out.status <> 'ASSIGNED' then
    raise exception 'This assignment has already been returned' using errcode = '23514';
  end if;

  update public.inventory_assignments
  set status = 'RETURNED', returned_at = now(), returned_by = a.id,
      note = case when clean_note <> '' then clean_note else note end
  where id = p_assignment_id
  returning * into row_out;

  perform erp_private.revise(a, 'inventory', row_out.asset_id, 'UPDATE', null, null, 'Returned ' || row_out.quantity || ' unit(s) from ' || row_out.assignee_name);
  return to_jsonb(row_out);
end $$;

revoke all on function public.issue_library_book(text, text, text, date, text) from public, anon;
revoke all on function public.return_library_book(uuid, text) from public, anon;
revoke all on function public.assign_inventory_asset(text, text, text, text, integer, text) from public, anon;
revoke all on function public.return_inventory_asset(uuid, text) from public, anon;

grant execute on function public.issue_library_book(text, text, text, date, text) to authenticated;
grant execute on function public.return_library_book(uuid, text) to authenticated;
grant execute on function public.assign_inventory_asset(text, text, text, text, integer, text) to authenticated;
grant execute on function public.return_inventory_asset(uuid, text) to authenticated;

commit;
