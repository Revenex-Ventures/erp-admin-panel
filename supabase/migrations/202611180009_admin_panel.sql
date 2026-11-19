begin;
-- Revenex ERP admin panel: management write access on top of migration 8.
-- Every policy keeps the existing tenant boundary (context_ok) and the
-- existing staff definition (PRINCIPAL or ADMIN) from migration 1.
-- Apply AFTER 202610210008_assistant_security.sql. No secrets in this file.

-- 1. Staff may read the staff/student account directory of their own school.
-- The scoping goes through the security-definer helpers, never a raw subquery
-- on profiles itself: a policy that selects its own table recurses forever
-- (caught by disposable-Postgres validation, which returned
-- "infinite recursion detected in policy for relation profiles").
create policy profiles_staff_read on public.profiles for select to authenticated
 using (erp_private.staff() and erp_private.context_ok(school_id,session_id));

-- 2. School structure: classes, sections, subjects and timetables are managed by staff.
create policy classes_staff_insert on public.classes for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy classes_staff_update on public.classes for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy classes_staff_delete on public.classes for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

create policy sections_staff_insert on public.sections for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy sections_staff_update on public.sections for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy sections_staff_delete on public.sections for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

create policy subjects_staff_insert on public.subjects for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy subjects_staff_update on public.subjects for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy subjects_staff_delete on public.subjects for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

create policy timetables_staff_insert on public.timetables for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy timetables_staff_update on public.timetables for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy timetables_staff_delete on public.timetables for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

-- 3. Student records: staff may correct or remove them. Enrolment still goes
-- through the public.enroll_student transaction from migration 7.
create policy students_staff_update on public.students for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy students_staff_delete on public.students for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

-- 4. Teacher records: staff may edit payloads of existing teachers. Creating or
-- removing teacher logins stays with the admin-accounts edge function (service role).
create policy teachers_staff_update on public.teachers for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());

-- 5. Parent-ward links are managed by staff.
create policy parent_links_staff_insert on public.parent_student_links for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy parent_links_staff_delete on public.parent_student_links for delete to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff());

-- 6. Fee structure: staff may create and adjust fee records. Deletion stays disabled.
-- Verified payment fields (paidAmount, transactions) still change only through the
-- payment server: the trigger below rejects client edits of those fields.
create policy fee_records_staff_insert on public.fee_records for insert to authenticated
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());
create policy fee_records_staff_update on public.fee_records for update to authenticated
 using (erp_private.context_ok(school_id,session_id) and erp_private.staff())
 with check (erp_private.context_ok(school_id,session_id) and erp_private.staff());

create function erp_private.protect_fee_payments() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is not null and ((new.payload->>'paidAmount') is distinct from (old.payload->>'paidAmount')
  or (new.payload->'transactions') is distinct from (old.payload->'transactions')) then
  raise exception 'Verified payment fields change only through the payment server' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function erp_private.protect_fee_payments() from public,anon,authenticated;
create trigger fee_payment_fields before update on public.fee_records
 for each row execute function erp_private.protect_fee_payments();

-- 6b. Table privileges for the staff-write policies above. The original
-- migrations granted panel-visible tables SELECT only, so every staff_write
-- policy was unusable until granted here (caught by disposable-Postgres
-- validation: the panel's own fee-structure edit failed with plain
-- "permission denied" before the payment-field trigger could even run).
-- Grants match the policies 1:1 and nothing more: students inserts stay with
-- enroll_student (RPC), fee_records inserts stay with enrollment/payment
-- paths, and payment fields stay trigger-protected even with UPDATE granted.
grant insert, update, delete on public.classes to authenticated;
grant insert, update, delete on public.sections to authenticated;
grant insert, update, delete on public.subjects to authenticated;
grant insert, update, delete on public.timetables to authenticated;
grant update, delete on public.students to authenticated;
grant update on public.teachers to authenticated;
grant update on public.fee_records to authenticated;

-- 7. Leave review: one authorized transaction. Field semantics stay enforced by
-- erp_private.validate_leave (migration 4). No audit trigger exists on
-- leave_requests, so this function writes the audit_logs row itself (same
-- columns/pattern as migration 5).
create function public.review_leave(p_leave text,p_status text,p_remark text default '') returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; lr public.leave_requests;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Review denied' using errcode='42501'; end if;
 if p_status not in ('APPROVED','REJECTED') then raise exception 'Invalid status' using errcode='23514'; end if;
 if p_remark is null or length(p_remark)>500 then raise exception 'Invalid remark' using errcode='23514'; end if;
 select * into lr from public.leave_requests where id=p_leave and school_id=actor.school_id and session_id=actor.session_id;
 if not found then raise exception 'Leave not found' using errcode='42501'; end if;
 if lr.payload->>'status' is distinct from 'PENDING' then raise exception 'Leave already reviewed' using errcode='23514'; end if;
 update public.leave_requests set payload=payload||jsonb_build_object('status',p_status,'approverRemark',btrim(p_remark)) where id=lr.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(lr.school_id,lr.session_id,actor.id,'LEAVE_'||p_status,'leave_requests',lr.id);
 insert into public.notifications(school_id,session_id,recipient_id,title,message,category)
 values(lr.school_id,lr.session_id,lr.owner_id,'Leave '||lower(p_status),
  coalesce(lr.payload->>'leaveType','Leave')||' request '||lower(p_status)||case when btrim(p_remark)<>'' then ': '||btrim(p_remark) else '' end,'SYSTEM');
end $$;
revoke all on function public.review_leave(text,text,text) from public,anon;
grant execute on function public.review_leave(text,text,text) to authenticated;

commit;
