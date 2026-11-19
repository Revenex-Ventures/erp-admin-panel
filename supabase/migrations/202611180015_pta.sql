begin;
-- PTA module: member directory + meeting records. Bookkeeping only -
-- no messages or invites are sent to members from anywhere in this module.
create table public.pta_members (
 id text primary key, school_id text not null, session_id text not null, payload jsonb not null,
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id));
create table public.pta_meetings (
 id text primary key, school_id text not null, session_id text not null, payload jsonb not null,
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id));

alter table public.pta_members enable row level security;
alter table public.pta_meetings enable row level security;
revoke all on public.pta_members from anon, authenticated;
revoke all on public.pta_meetings from anon, authenticated;

create policy pta_members_staff on public.pta_members for select to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_members_staff_write on public.pta_members for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_members_staff_update on public.pta_members for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_members_staff_delete on public.pta_members for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

create policy pta_meetings_staff on public.pta_meetings for select to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_meetings_staff_write on public.pta_meetings for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_meetings_staff_update on public.pta_meetings for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy pta_meetings_staff_delete on public.pta_meetings for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

grant select, insert, update, delete on public.pta_members to authenticated;
grant select, insert, update, delete on public.pta_meetings to authenticated;

-- Same audit shape as every other managed table (capture_change from migration 2).
create trigger audit_pta_members after insert or update on public.pta_members
 for each row execute function erp_private.capture_change();
create trigger audit_pta_meetings after insert or update on public.pta_meetings
 for each row execute function erp_private.capture_change();
commit;
