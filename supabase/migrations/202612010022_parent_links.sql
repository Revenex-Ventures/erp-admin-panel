begin;
-- Parent-student linking RPCs (migration 22).
--
-- Migration 0009 already lets staff insert and delete parent_student_links
-- directly, and the composite foreign keys keep every link inside one school
-- and session. What that path does not check is the account type (a TEACHER
-- profile could be linked as a "parent"), deactivated accounts, sensible limits,
-- or audit. These RPCs add those checks; the panel uses them instead of table
-- writes. The direct policies are left in place (the Android app and older
-- panel builds may rely on them); nothing is narrowed here.
--
-- Limits (adjustable here): 6 linked parent accounts per student, 12 students
-- per parent account.

create function public.link_parent_student(p_parent uuid, p_student text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; par public.profiles; st public.students; lid text; made boolean:=false;
begin
 a:=erp_private.admissions_actor();
 select * into par from public.profiles where id=p_parent and school_id=a.school_id and session_id=a.session_id;
 if not found or par.role<>'PARENT' then raise exception 'Choose an account with the Parent role in this school' using errcode='23514'; end if;
 if par.deactivated_at is not null then raise exception 'That parent account is deactivated' using errcode='23514'; end if;
 select * into st from public.students where id=p_student and school_id=a.school_id and session_id=a.session_id;
 if not found then raise exception 'Student not found in this school and session' using errcode='23514'; end if;
 lid:='link_'||substr(replace(par.id::text,'-',''),1,12)||'_'||st.id;
 if length(lid)>120 then raise exception 'Student id is too long to link' using errcode='23514'; end if;
 if not exists(select 1 from public.parent_student_links l where l.parent_id=par.id and l.student_id=st.id) then
  if (select count(*) from public.parent_student_links l where l.student_id=st.id)>=6 then
   raise exception 'This student already has 6 linked parent accounts' using errcode='23514'; end if;
  if (select count(*) from public.parent_student_links l where l.parent_id=par.id)>=12 then
   raise exception 'This parent account already has 12 linked students' using errcode='23514'; end if;
  insert into public.parent_student_links(id,school_id,session_id,parent_id,student_id)
  values (lid,a.school_id,a.session_id,par.id,st.id) on conflict do nothing;
  made:=true;
  insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
  values (a.school_id,a.session_id,a.id,'PARENT_LINKED','parent_student_links',lid);
 end if;
 return jsonb_build_object('id',coalesce((select l.id from public.parent_student_links l where l.parent_id=par.id and l.student_id=st.id),lid),
  'parent_id',par.id,'student_id',st.id,'created',made);
end $$;

create function public.unlink_parent_student(p_link text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; l public.parent_student_links;
begin
 a:=erp_private.admissions_actor();
 select * into l from public.parent_student_links where id=p_link and school_id=a.school_id and session_id=a.session_id;
 if not found then raise exception 'Link not found' using errcode='P0002'; end if;
 delete from public.parent_student_links where id=l.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values (a.school_id,a.session_id,a.id,'PARENT_UNLINKED','parent_student_links',l.id);
end $$;

revoke all on function public.link_parent_student(uuid,text), public.unlink_parent_student(text) from public, anon;
grant execute on function public.link_parent_student(uuid,text), public.unlink_parent_student(text) to authenticated;

-- Rollback: drop function public.link_parent_student(uuid,text); drop function public.unlink_parent_student(text);
commit;
