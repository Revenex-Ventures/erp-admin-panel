begin;

alter table public.transport_routes add constraint transport_route_scope unique(school_id,session_id,id);
create table public.transport_allocations (
 school_id text not null,
 session_id text not null,
 student_id text not null,
 route_id text not null,
 assigned_at timestamptz not null default now(),
 assigned_by uuid not null references public.profiles(id),
 primary key(school_id,session_id,student_id),
 foreign key(school_id,session_id,student_id) references public.students(school_id,session_id,id),
 foreign key(school_id,session_id,route_id) references public.transport_routes(school_id,session_id,id)
);
create index transport_allocations_route on public.transport_allocations(school_id,session_id,route_id);
alter table public.transport_allocations enable row level security;
revoke all on public.transport_allocations from public,anon,authenticated;
grant select on public.transport_allocations to authenticated;
create policy transport_allocations_read on public.transport_allocations for select to authenticated using (
 erp_private.context_ok(school_id,session_id) and (erp_private.staff() or erp_private.own_student(student_id))
);
alter publication supabase_realtime add table public.transport_allocations;

-- Existing seat totals can represent reserved places without a student record.
-- Preserve those counts and prevent a later edit from going below linked seats.
create function erp_private.transport_route_seat_floor() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if coalesce((new.payload->>'assignedStudents')::integer,0) < (
  select count(*) from public.transport_allocations where school_id=new.school_id and session_id=new.session_id and route_id=new.id
 ) then raise exception 'Seats in use cannot be below the number of linked students' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function erp_private.transport_route_seat_floor() from public,anon,authenticated;
create trigger linked_transport_seat_floor before update of payload on public.transport_routes
 for each row execute function erp_private.transport_route_seat_floor();

create function public.assign_student_transport(
 p_student text,p_route text,p_expected_route text,p_reason text
) returns text language plpgsql security definer set search_path='' as $$
declare
 actor public.profiles;
 previous text;
 route_row public.transport_routes;
 seats integer;
 reason text;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for transport allocation' using errcode='42501';
 end if;
 reason:=erp_private.need_reason(p_reason,'change a transport allocation');
 perform 1 from public.students where id=p_student and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found then raise exception 'Student is outside the current school and session' using errcode='42501'; end if;
 select route_id into previous from public.transport_allocations
  where school_id=actor.school_id and session_id=actor.session_id and student_id=p_student;
 if previous is not distinct from p_route then return previous; end if;
 if p_expected_route is distinct from previous then
  raise exception 'Transport allocation changed. Refresh before retrying.' using errcode='40001';
 end if;
 -- A single, deterministic route lock order makes simultaneous moves safe.
 perform 1 from public.transport_routes where school_id=actor.school_id and session_id=actor.session_id
  and id in (previous,p_route) order by id for update;
 if p_route is not null then
  select * into route_row from public.transport_routes where id=p_route and school_id=actor.school_id and session_id=actor.session_id;
  if not found then raise exception 'Route is outside the current school and session' using errcode='42501'; end if;
  seats:=coalesce((route_row.payload->>'assignedStudents')::integer,0);
  if seats>=coalesce((route_row.payload->>'totalCapacity')::integer,0) then
   raise exception 'The route has no available seats' using errcode='23514';
  end if;
  insert into public.transport_allocations(school_id,session_id,student_id,route_id,assigned_by)
   values(actor.school_id,actor.session_id,p_student,p_route,actor.id)
  on conflict(school_id,session_id,student_id) do update set
   route_id=excluded.route_id,assigned_at=now(),assigned_by=excluded.assigned_by;
  update public.transport_routes set payload=jsonb_set(payload,'{assignedStudents}',to_jsonb(seats+1))
   where id=p_route;
 else
  delete from public.transport_allocations where school_id=actor.school_id and session_id=actor.session_id and student_id=p_student;
 end if;
 if previous is not null then
  update public.transport_routes set payload=jsonb_set(payload,'{assignedStudents}',
   to_jsonb(greatest(0,coalesce((payload->>'assignedStudents')::integer,0)-1))) where id=previous;
 end if;
 perform erp_private.revise(actor,'transport_allocations',p_student,
  case when previous is null then 'CREATE' when p_route is null then 'DELETE' else 'UPDATE' end,
  case when previous is not null then jsonb_build_object('route_id',previous) else null end,
  case when p_route is not null then jsonb_build_object('route_id',p_route) else null end,reason);
 return p_route;
end $$;
revoke all on function public.assign_student_transport(text,text,text,text) from public,anon;
grant execute on function public.assign_student_transport(text,text,text,text) to authenticated;

create function public.child_transport(p_student text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('routeNumber',r.payload->>'routeNumber','routeName',r.payload->>'routeName',
  'vehicleNumber',r.payload->>'vehicleNumber','stops',r.payload->'stops',
  'pickupStartTime',r.payload->>'pickupStartTime','dropStartTime',r.payload->>'dropStartTime')
 from public.transport_allocations a join public.transport_routes r
  on (r.school_id,r.session_id,r.id)=(a.school_id,a.session_id,a.route_id)
 where a.student_id=p_student and erp_private.own_student(a.student_id)
   and erp_private.context_ok(a.school_id,a.session_id)
$$;
revoke all on function public.child_transport(text) from public,anon;
grant execute on function public.child_transport(text) to authenticated;

commit;
