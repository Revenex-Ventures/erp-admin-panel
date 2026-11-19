-- Next Year Fees: copy the current session's fee structures into a later
-- session as an explicit DRAFT, editable, and only turned into real fee
-- obligations by a separate publish action. User decision 2026-11-18
-- (WhatsApp): admins start from a copy of this year's structure and edit it.
-- NOT approved: automatic charging, publishing, increments. Drafts are not
-- fee_records, so session rollover can never silently bill anyone. Per-student
-- discounts reset to zero on copy (last year's concession is not an ongoing
-- entitlement). Class/division labels carry as source-year reference only;
-- real mapping happens at publish from target-session enrollment.
begin;

create table public.fee_structure_drafts (
 id uuid primary key default gen_random_uuid(),
 school_id text not null, session_id text not null, student_id text not null,
 payload jsonb not null,
 status text not null default 'DRAFT' check(status in ('DRAFT','PUBLISHED')),
 created_by uuid not null, created_at timestamptz not null default now(),
 published_at timestamptz,
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id),
 unique(school_id,session_id,student_id)
);
alter table public.fee_structure_drafts enable row level security;
revoke all on public.fee_structure_drafts from anon,authenticated;
create policy fee_drafts_read on public.fee_structure_drafts for select to authenticated using (
 erp_private.context_ok(school_id, (select p.session_id from public.profiles p where p.id=auth.uid()))
 and erp_private.staff());
grant select on public.fee_structure_drafts to authenticated,service_role;

-- 1. Copy current-session structures into target-session drafts. Idempotent:
-- an existing draft for the same student is skipped, never overwritten.
-- Discounts reset to 0; dueDate cleared; payment state starts empty by
-- definition (drafts hold no ledger fields at all).
create function public.copy_fee_structure(p_target_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; r record; copied integer:=0; skipped integer:=0; -- r is record: the loop row carries students.admissionNumber alongside fee_records.*
 t bigint; x bigint; tr bigint; ll bigint;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Copy denied' using errcode='42501'; end if;
 if p_target_session is null or p_target_session=actor.session_id
  or not exists(select 1 from public.academic_sessions s where s.school_id=actor.school_id and s.id=p_target_session)
 then raise exception 'Unknown target session' using errcode='23514'; end if;
 for r in select f.*, st.payload->>'admissionNumber' as adm from public.fee_records f
  join public.students st on st.school_id=f.school_id and st.session_id=f.session_id and st.id=f.student_id
  where f.school_id=actor.school_id and f.session_id=actor.session_id loop
  if exists(select 1 from public.fee_structure_drafts d where d.school_id=r.school_id and d.session_id=p_target_session and d.student_id=r.student_id)
  then skipped:=skipped+1; continue; end if;
  t=coalesce(nullif(r.payload->>'tuitionFee','')::bigint,0);
  x=coalesce(nullif(r.payload->>'examFee','')::bigint,0);
  tr=coalesce(nullif(r.payload->>'transportFee','')::bigint,0);
  ll=coalesce(nullif(r.payload->>'labLibraryFee','')::bigint,0);
  insert into public.fee_structure_drafts(school_id,session_id,student_id,payload,created_by)
  values(actor.school_id,p_target_session,r.student_id,jsonb_build_object(
   'studentId',r.student_id,'studentName',r.payload->>'studentName',
   'classGrade',r.payload->>'classGrade','division',r.payload->>'division',
   'tuitionFee',t,'examFee',x,'transportFee',tr,'labLibraryFee',ll,
   'discountScholarship',0,'totalFee',t+x+tr+ll,'dueDate','',
   -- Cross-session identity key. students.id is globally unique in the real
   -- schema (re-enrollment creates a NEW id), so publish can only ever match
   -- on admission number - disposable-Postgres validation caught id-matching
   -- being dead code there. Never written into published fee_records.
   'admissionNumber',coalesce(r.adm,''),
   -- informational only: last year's discount for explicit staff review;
   -- never written into published fee_records.
   'priorDiscountScholarship',coalesce(nullif(r.payload->>'discountScholarship','')::bigint,0)),actor.id);
  copied:=copied+1;
 end loop;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'FEE_STRUCTURE_COPIED','fee_structure_drafts',p_target_session);
 return jsonb_build_object('copied',copied,'skipped',skipped,'target',p_target_session);
end $$;
revoke all on function public.copy_fee_structure(text) from public,anon;
grant execute on function public.copy_fee_structure(text) to authenticated;

-- 2. Staff-only read of a session's drafts (cross-session read must not rely
-- on the panel's session-scoped table policies).
create function public.list_fee_drafts(p_session text) returns setof public.fee_structure_drafts
language plpgsql security definer set search_path='' as $$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Draft read denied' using errcode='42501'; end if;
 if not exists(select 1 from public.academic_sessions s where s.school_id=actor.school_id and s.id=p_session)
  then raise exception 'Unknown session' using errcode='23514'; end if;
 return query select * from public.fee_structure_drafts d where d.school_id=actor.school_id and d.session_id=p_session order by d.created_at;
end $$;
revoke all on function public.list_fee_drafts(text) from public,anon;
grant execute on function public.list_fee_drafts(text) to authenticated;

-- 3. Edit a draft. Same whitelist and math as the panel's fee edit. Drafts
-- hold no payment fields, so payment truth cannot be touched here.
create function public.adjust_fee_draft(p_draft uuid,p_patch jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; d public.fee_structure_drafts;
 t bigint; x bigint; tr bigint; ll bigint; dis bigint;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Adjust denied' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch) is distinct from 'object'
  or (select count(*) from jsonb_object_keys(p_patch) k where k<>all(array['tuitionFee','examFee','transportFee','labLibraryFee','discountScholarship','dueDate']))>0
 then raise exception 'Invalid draft patch' using errcode='23514'; end if;
 select * into d from public.fee_structure_drafts where id=p_draft and school_id=actor.school_id for update;
 if not found or d.status<>'DRAFT' then raise exception 'Draft not found' using errcode='P0002'; end if;
 t=coalesce((p_patch->>'tuitionFee')::bigint,(d.payload->>'tuitionFee')::bigint,0);
 x=coalesce((p_patch->>'examFee')::bigint,(d.payload->>'examFee')::bigint,0);
 tr=coalesce((p_patch->>'transportFee')::bigint,(d.payload->>'transportFee')::bigint,0);
 ll=coalesce((p_patch->>'labLibraryFee')::bigint,(d.payload->>'labLibraryFee')::bigint,0);
 dis=coalesce((p_patch->>'discountScholarship')::bigint,(d.payload->>'discountScholarship')::bigint,0);
 if least(t,x,tr,ll,dis)<0 or greatest(t,x,tr,ll,dis)>1000000000 then raise exception 'Invalid fee amounts' using errcode='23514'; end if;
 update public.fee_structure_drafts set payload=d.payload||jsonb_build_object(
  'tuitionFee',t,'examFee',x,'transportFee',tr,'labLibraryFee',ll,'discountScholarship',dis,
  'totalFee',greatest(0,t+x+tr+ll-dis),
  'dueDate',coalesce(nullif(btrim(p_patch->>'dueDate'),''),d.payload->>'dueDate',''))
 where id=d.id;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'FEE_DRAFT_ADJUSTED','fee_structure_drafts',d.id::text);
end $$;
revoke all on function public.adjust_fee_draft(uuid,jsonb) from public,anon;
grant execute on function public.adjust_fee_draft(uuid,jsonb) to authenticated;

-- 3b. Pre-publish preview: how many drafts map to students actually enrolled
-- in the target session, so the confirmation states the true count.
create function public.fee_draft_preview(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; total integer; eligible integer; unmapped text[];
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Preview denied' using errcode='42501'; end if;
 select count(*),
  count(*) filter (where exists(select 1 from public.students st where st.school_id=d.school_id and st.session_id=d.session_id
   and btrim(coalesce(d.payload->>'admissionNumber',''))<>'' and lower(btrim(st.payload->>'admissionNumber'))=lower(btrim(d.payload->>'admissionNumber')))),
  coalesce(array_agg(d.payload->>'studentName') filter (where not exists(select 1 from public.students st where st.school_id=d.school_id and st.session_id=d.session_id
   and btrim(coalesce(d.payload->>'admissionNumber',''))<>'' and lower(btrim(st.payload->>'admissionNumber'))=lower(btrim(d.payload->>'admissionNumber')))),'{}')
 into total, eligible, unmapped
 from public.fee_structure_drafts d where d.school_id=actor.school_id and d.session_id=p_session and d.status='DRAFT';
 return jsonb_build_object('total',total,'eligible',eligible,'unmapped',unmapped);
end $$;
revoke all on function public.fee_draft_preview(text) from public,anon;
grant execute on function public.fee_draft_preview(text) to authenticated;

-- 4. Publish: turn drafts into REAL fee obligations. Only students actually
-- enrolled in the target session receive a record, mapped to their real
-- target section (never the source year's class). Already-published or
-- already-existing records are skipped, so publish is safe to re-run.
-- NOTE: this action creates billing obligations - separate owner approval
-- required before it is wired to production.
create function public.publish_fee_structure(p_session text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.profiles; d public.fee_structure_drafts; st public.students;
 grade text; published integer:=0; skipped integer:=0; unmapped text[]:='{}'; nid text;
begin
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Publish denied' using errcode='42501'; end if;
 if p_session is null or not exists(select 1 from public.academic_sessions s where s.school_id=actor.school_id and s.id=p_session)
  then raise exception 'Unknown session' using errcode='23514'; end if;
 for d in select * from public.fee_structure_drafts where school_id=actor.school_id and session_id=p_session and status='DRAFT' loop
  select * into st from public.students where school_id=actor.school_id and session_id=p_session
   and btrim(coalesce(d.payload->>'admissionNumber',''))<>'' and lower(btrim(payload->>'admissionNumber'))=lower(btrim(d.payload->>'admissionNumber'));
  if not found then unmapped:=unmapped||coalesce(d.payload->>'studentName',d.student_id); continue; end if;
  if exists(select 1 from public.fee_records f where f.school_id=actor.school_id and f.session_id=p_session and f.student_id=st.id)
  then skipped:=skipped+1; continue; end if;
  select c.grade into grade from public.sections sec join public.classes c on c.id=sec.class_id and c.school_id=sec.school_id and c.session_id=sec.session_id
  where sec.id=st.section_id;
  nid='published_'||p_session||'_'||d.student_id;
  insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload)
  values(nid,actor.school_id,p_session,st.section_id,st.id,jsonb_build_object(
   'id',nid,'studentId',st.id,'studentName',d.payload->>'studentName',
   'classGrade',coalesce(grade,d.payload->>'classGrade',''),'division',coalesce(st.payload->>'division',d.payload->>'division',''),
   'tuitionFee',(d.payload->>'tuitionFee')::bigint,'examFee',(d.payload->>'examFee')::bigint,
   'transportFee',(d.payload->>'transportFee')::bigint,'labLibraryFee',(d.payload->>'labLibraryFee')::bigint,
   'discountScholarship',(d.payload->>'discountScholarship')::bigint,'totalFee',(d.payload->>'totalFee')::bigint,
   'paidAmount',0,'status','PENDING','dueDate',coalesce(d.payload->>'dueDate',''),'transactions','[]'::jsonb));
  update public.fee_structure_drafts set status='PUBLISHED', published_at=now() where id=d.id;
  published:=published+1;
 end loop;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(actor.school_id,actor.session_id,actor.id,'FEE_STRUCTURE_PUBLISHED','fee_records',p_session);
 return jsonb_build_object('published',published,'skipped',skipped,'unmapped',unmapped,'session',p_session);
end $$;
revoke all on function public.publish_fee_structure(text) from public,anon;
grant execute on function public.publish_fee_structure(text) to authenticated;
commit;
