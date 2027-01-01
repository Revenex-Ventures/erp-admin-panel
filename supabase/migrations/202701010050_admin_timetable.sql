-- Preserve section reads and existing tenant, deactivation and assurance checks.
create policy timetable_admin_insert on public.timetables as restrictive for insert to authenticated
 with check (erp_private.has_role(array['ADMIN']::public.erp_role[]));
create policy timetable_admin_update on public.timetables as restrictive for update to authenticated
 using (erp_private.has_role(array['ADMIN']::public.erp_role[]))
 with check (erp_private.has_role(array['ADMIN']::public.erp_role[]));
create policy timetable_admin_delete on public.timetables as restrictive for delete to authenticated
 using (erp_private.has_role(array['ADMIN']::public.erp_role[]));

create function erp_private.check_slot_conflict() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare
 p jsonb := new.payload;
 d text := p->>'dayOfWeek';
 a text := p->>'startTime';
 b text := p->>'endTime';
 teacher text := lower(btrim(p->>'teacherName'));
begin
 -- Class renames also update labels on legacy timetable rows.
 if tg_op='UPDATE' and new.section_id=old.section_id and
    (p - 'classGrade' - 'division')=(old.payload - 'classGrade' - 'division') then return new; end if;
 if d is null or d not in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday')
    or coalesce(p->>'periodNumber','') !~ '^([1-9]|1[0-2])$'
    or coalesce(a,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or coalesce(b,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or a>=b or nullif(btrim(p->>'subject'),'') is null then
    raise exception 'Invalid timetable day, period, time or subject' using errcode='23514';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(new.school_id,new.session_id,d)::text,0));
 if exists(select 1 from public.timetables t where t.school_id=new.school_id
   and t.session_id=new.session_id and t.id<>new.id and t.payload->>'dayOfWeek'=d
   and ((t.section_id=new.section_id and t.payload->>'periodNumber'=p->>'periodNumber')
     or ((t.section_id=new.section_id or (teacher<>'' and lower(btrim(t.payload->>'teacherName'))=teacher))
       and t.payload->>'startTime'<b and t.payload->>'endTime'>a))) then
    raise exception 'Section or teacher already scheduled for this period or time' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function erp_private.check_slot_conflict() from public;
create trigger timetable_conflict before insert or update on public.timetables
 for each row execute function erp_private.check_slot_conflict();
