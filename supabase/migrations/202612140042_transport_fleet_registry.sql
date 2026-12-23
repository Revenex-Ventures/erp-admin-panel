begin;
-- 202612140042_transport_fleet_registry
-- Reason: transport routes used to store a vehicle number and driver name as loose
-- text in the route payload. There was no vehicle/driver/attendant registry, so
-- insurance, fitness, licenses, status and route assignments could not be tracked.
-- This migration adds an additive registry plus a route-crew assignment:
--   1. public.transport_vehicles - one row per bus/van with capacity and document dates.
--   2. public.transport_staff     - drivers and attendants with role, phone and license.
--   3. public.transport_route_crew - which vehicle/driver/attendant serves a route.
--   4. Validated RPCs (RPC-only writes, ADMIN/PRINCIPAL at AAL2, a reason for
--      removals/assignments, record_revisions audit).
-- The route payload keeps its legacy vehicleNumber/driverName/driverPhone fields
-- because the Android Parent client reads them through child_transport(); every
-- crew assignment refreshes that snapshot so both clients stay consistent.
-- No billing, no automatic fee charge, no existing row is changed by this file.
-- Rollback: drop the five public functions below and the three new tables (export
-- record_revisions first; the route payload snapshot is not reverted automatically).

-- ----------------------------------------------------------- 1. registry tables
create table if not exists public.transport_vehicles (
 school_id text not null,
 session_id text not null,
 id text not null,
 owner_id uuid references public.profiles(id),
 payload jsonb not null,
 primary key(school_id,session_id,id),
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id)
);
create index if not exists transport_vehicles_session on public.transport_vehicles(school_id,session_id);
alter table public.transport_vehicles enable row level security;
revoke all on public.transport_vehicles from public,anon,authenticated;
grant select on public.transport_vehicles to authenticated;
grant select on public.transport_vehicles to service_role;
drop policy if exists transport_vehicles_read on public.transport_vehicles;
create policy transport_vehicles_read on public.transport_vehicles for select to authenticated using (
 erp_private.context_ok(school_id,session_id)
 and (erp_private.staff() or erp_private.has_role(array['TRANSPORT_MANAGER']::public.erp_role[]))
);

create table if not exists public.transport_staff (
 school_id text not null,
 session_id text not null,
 id text not null,
 owner_id uuid references public.profiles(id),
 payload jsonb not null,
 primary key(school_id,session_id,id),
 foreign key(school_id,session_id) references public.academic_sessions(school_id,id)
);
create index if not exists transport_staff_session on public.transport_staff(school_id,session_id);
alter table public.transport_staff enable row level security;
revoke all on public.transport_staff from public,anon,authenticated;
grant select on public.transport_staff to authenticated;
grant select on public.transport_staff to service_role;
drop policy if exists transport_staff_read on public.transport_staff;
create policy transport_staff_read on public.transport_staff for select to authenticated using (
 erp_private.context_ok(school_id,session_id)
 and (erp_private.staff() or erp_private.has_role(array['TRANSPORT_MANAGER']::public.erp_role[]))
);

create table if not exists public.transport_route_crew (
 school_id text not null,
 session_id text not null,
 route_id text not null,
 vehicle_id text,
 driver_id text,
 attendant_id text,
 assigned_at timestamptz not null default now(),
 assigned_by uuid not null references public.profiles(id),
 primary key(school_id,session_id,route_id),
 foreign key(school_id,session_id,route_id) references public.transport_routes(school_id,session_id,id) on delete cascade,
 foreign key(school_id,session_id,vehicle_id) references public.transport_vehicles(school_id,session_id,id),
 foreign key(school_id,session_id,driver_id) references public.transport_staff(school_id,session_id,id),
 foreign key(school_id,session_id,attendant_id) references public.transport_staff(school_id,session_id,id)
);
create index if not exists transport_route_crew_vehicle on public.transport_route_crew(school_id,session_id,vehicle_id);
create index if not exists transport_route_crew_driver on public.transport_route_crew(school_id,session_id,driver_id);
create index if not exists transport_route_crew_attendant on public.transport_route_crew(school_id,session_id,attendant_id);
alter table public.transport_route_crew enable row level security;
revoke all on public.transport_route_crew from public,anon,authenticated;
grant select on public.transport_route_crew to authenticated;
grant select on public.transport_route_crew to service_role;
drop policy if exists transport_route_crew_read on public.transport_route_crew;
create policy transport_route_crew_read on public.transport_route_crew for select to authenticated using (
 erp_private.context_ok(school_id,session_id)
 and (erp_private.staff() or erp_private.has_role(array['TRANSPORT_MANAGER']::public.erp_role[]))
);

-- --------------------------------------------------------------- 2. helpers
-- Optional ISO date column: empty when absent, otherwise a real YYYY-MM-DD date.
create or replace function erp_private.transport_date(p jsonb, k text) returns text
language plpgsql immutable set search_path='' as $$
declare v text;
begin
 v:=erp_private.admission_text(p,k,10);
 if v='' then return ''; end if;
 if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception '% must be a date like 2026-12-31', k using errcode='23514'; end if;
 begin perform v::date; exception when others then raise exception '% is not a real date', k using errcode='23514'; end;
 return v;
end $$;
revoke all on function erp_private.transport_date(jsonb,text) from public,anon,authenticated;

-- ----------------------------------------------------- 3. vehicle create/edit
create or replace function public.save_transport_vehicle(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_vehicles; res public.transport_vehicles;
 clean jsonb; rid text; vnum text; cap bigint; stat text; why text;
begin
 a:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for fleet changes' using errcode='42501'; end if;
 perform erp_private.check_keys(p_payload,array['id','schoolId','vehicleNumber','registrationNumber','makeModel',
  'seatingCapacity','insuranceExpiry','fitnessExpiry','status','notes'],'vehicle');
 vnum:=erp_private.admission_text(p_payload,'vehicleNumber',20,true);
 cap:=erp_private.whole_number(p_payload,'seatingCapacity',1,200);
 stat:=upper(nullif(erp_private.admission_text(p_payload,'status',20),''));
 if stat is null then stat:='ACTIVE'; end if;
 if stat not in ('ACTIVE','MAINTENANCE','RETIRED') then raise exception 'Unknown vehicle status' using errcode='23514'; end if;
 clean:=jsonb_build_object('vehicleNumber',vnum,
  'registrationNumber',erp_private.admission_text(p_payload,'registrationNumber',30),
  'makeModel',erp_private.admission_text(p_payload,'makeModel',60),
  'seatingCapacity',cap,
  'insuranceExpiry',erp_private.transport_date(p_payload,'insuranceExpiry'),
  'fitnessExpiry',erp_private.transport_date(p_payload,'fitnessExpiry'),
  'status',stat,
  'notes',erp_private.admission_text(p_payload,'notes',300));
 if p_id is not null and btrim(p_id)<>'' then
  select * into old from public.transport_vehicles where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
  if not found then raise exception 'Vehicle not found' using errcode='P0002'; end if;
  if exists(select 1 from public.transport_vehicles x where x.school_id=a.school_id and x.session_id=a.session_id
   and x.id<>p_id and lower(x.payload->>'vehicleNumber')=lower(vnum)) then
   raise exception 'Another vehicle already uses that number' using errcode='23514'; end if;
  if stat<>'ACTIVE' and exists(select 1 from public.transport_route_crew c where c.school_id=a.school_id
   and c.session_id=a.session_id and c.vehicle_id=p_id) then
   raise exception 'Remove this vehicle from its route before retiring it' using errcode='23514'; end if;
  if exists(select 1 from public.transport_route_crew c join public.transport_routes r
   on r.school_id=c.school_id and r.session_id=c.session_id and r.id=c.route_id
   where c.school_id=a.school_id and c.session_id=a.session_id and c.vehicle_id=p_id
   and coalesce((r.payload->>'assignedStudents')::bigint,0)>cap) then
   raise exception 'This vehicle has fewer seats than the students already assigned to its route' using errcode='23514'; end if;
  why:=coalesce(p_reason,'');
  update public.transport_vehicles set payload=clean||jsonb_build_object('id',p_id,'schoolId',a.school_id)
   where id=p_id and school_id=a.school_id and session_id=a.session_id returning * into res;
  perform erp_private.revise(a,'transport_vehicles',p_id,'UPDATE',old.payload,res.payload,why);
 else
  if exists(select 1 from public.transport_vehicles x where x.school_id=a.school_id and x.session_id=a.session_id
   and lower(x.payload->>'vehicleNumber')=lower(vnum)) then
   raise exception 'Another vehicle already uses that number' using errcode='23514'; end if;
  rid:='veh_'||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  insert into public.transport_vehicles(school_id,session_id,id,owner_id,payload)
   values(a.school_id,a.session_id,rid,a.id,clean||jsonb_build_object('id',rid,'schoolId',a.school_id))
   returning * into res;
  perform erp_private.revise(a,'transport_vehicles',rid,'CREATE',null,res.payload,coalesce(p_reason,''));
 end if;
 return jsonb_build_object('id',res.id,'payload',res.payload);
end $$;
revoke all on function public.save_transport_vehicle(text,jsonb,text) from public,anon;
grant execute on function public.save_transport_vehicle(text,jsonb,text) to authenticated;

create or replace function public.delete_transport_vehicle(p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_vehicles; why text;
begin
 a:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for fleet changes' using errcode='42501'; end if;
 why:=erp_private.need_reason(p_reason,'remove a vehicle');
 select * into old from public.transport_vehicles where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Vehicle not found' using errcode='P0002'; end if;
 if exists(select 1 from public.transport_route_crew c where c.school_id=a.school_id and c.session_id=a.session_id
  and c.vehicle_id=p_id) then
  raise exception 'Vehicle is assigned to a route. Reassign it before removing it' using errcode='23514'; end if;
 delete from public.transport_vehicles where id=p_id and school_id=a.school_id and session_id=a.session_id;
 perform erp_private.revise(a,'transport_vehicles',p_id,'DELETE',old.payload,null,why);
end $$;
revoke all on function public.delete_transport_vehicle(text,text) from public,anon;
grant execute on function public.delete_transport_vehicle(text,text) to authenticated;

-- ------------------------------------------------------- 4. staff create/edit
create or replace function public.save_transport_staff(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_staff; res public.transport_staff;
 clean jsonb; rid text; nm text; kind text; stat text; phone text; why text;
begin
 a:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for fleet changes' using errcode='42501'; end if;
 perform erp_private.check_keys(p_payload,array['id','schoolId','name','staffRole','phone','licenseNumber',
  'licenseExpiry','status','notes'],'transport staff');
 nm:=erp_private.admission_text(p_payload,'name',120,true);
 if length(nm)<2 then raise exception 'Name is too short' using errcode='23514'; end if;
 kind:=upper(erp_private.admission_text(p_payload,'staffRole',20,true));
 if kind not in ('DRIVER','ATTENDANT') then raise exception 'Staff role must be DRIVER or ATTENDANT' using errcode='23514'; end if;
 stat:=upper(nullif(erp_private.admission_text(p_payload,'status',20),''));
 if stat is null then stat:='ACTIVE'; end if;
 if stat not in ('ACTIVE','INACTIVE') then raise exception 'Unknown staff status' using errcode='23514'; end if;
 phone:=erp_private.admission_text(p_payload,'phone',20);
 if phone<>'' and phone !~ '^[+0-9][0-9 ()-]{5,19}$' then raise exception 'Phone number is not valid' using errcode='23514'; end if;
 clean:=jsonb_build_object('name',nm,'staffRole',kind,'phone',phone,
  'licenseNumber',erp_private.admission_text(p_payload,'licenseNumber',40),
  'licenseExpiry',erp_private.transport_date(p_payload,'licenseExpiry'),
  'status',stat,'notes',erp_private.admission_text(p_payload,'notes',300));
 if p_id is not null and btrim(p_id)<>'' then
  select * into old from public.transport_staff where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
  if not found then raise exception 'Transport staff member not found' using errcode='P0002'; end if;
  if (stat<>'ACTIVE' or kind<>(old.payload->>'staffRole')) and exists(select 1 from public.transport_route_crew c
   where c.school_id=a.school_id and c.session_id=a.session_id and (c.driver_id=p_id or c.attendant_id=p_id)) then
   raise exception 'Remove this person from their route before changing role or status' using errcode='23514'; end if;
  why:=coalesce(p_reason,'');
  update public.transport_staff set payload=clean||jsonb_build_object('id',p_id,'schoolId',a.school_id)
   where id=p_id and school_id=a.school_id and session_id=a.session_id returning * into res;
  perform erp_private.revise(a,'transport_staff',p_id,'UPDATE',old.payload,res.payload,why);
 else
  rid:='tst_'||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  insert into public.transport_staff(school_id,session_id,id,owner_id,payload)
   values(a.school_id,a.session_id,rid,a.id,clean||jsonb_build_object('id',rid,'schoolId',a.school_id))
   returning * into res;
  perform erp_private.revise(a,'transport_staff',rid,'CREATE',null,res.payload,coalesce(p_reason,''));
 end if;
 return jsonb_build_object('id',res.id,'payload',res.payload);
end $$;
revoke all on function public.save_transport_staff(text,jsonb,text) from public,anon;
grant execute on function public.save_transport_staff(text,jsonb,text) to authenticated;

create or replace function public.delete_transport_staff(p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_staff; why text;
begin
 a:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for fleet changes' using errcode='42501'; end if;
 why:=erp_private.need_reason(p_reason,'remove a transport staff member');
 select * into old from public.transport_staff where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Transport staff member not found' using errcode='P0002'; end if;
 if exists(select 1 from public.transport_route_crew c where c.school_id=a.school_id and c.session_id=a.session_id
  and (c.driver_id=p_id or c.attendant_id=p_id)) then
  raise exception 'This person is assigned to a route. Reassign the route before removing them' using errcode='23514'; end if;
 delete from public.transport_staff where id=p_id and school_id=a.school_id and session_id=a.session_id;
 perform erp_private.revise(a,'transport_staff',p_id,'DELETE',old.payload,null,why);
end $$;
revoke all on function public.delete_transport_staff(text,text) from public,anon;
grant execute on function public.delete_transport_staff(text,text) to authenticated;

-- -------------------------------------------------------- 5. route crew assign
-- A single transaction assigns the vehicle/driver/attendant to a route, refuses a
-- vehicle below the seats already in use, refreshes the route payload snapshot and
-- records one revision. Passing all three ids as null releases the route crew.
create or replace function public.set_route_crew(p_route text, p_vehicle text, p_driver text, p_attendant text, p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.profiles; route_row public.transport_routes; veh public.transport_vehicles;
 drv public.transport_staff; att public.transport_staff; before jsonb; after jsonb; snap jsonb; why text; used bigint;
begin
 a:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for transport crew changes' using errcode='42501'; end if;
 why:=erp_private.need_reason(p_reason,'change a route crew');
 select * into route_row from public.transport_routes
  where id=p_route and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Route is outside the current school and session' using errcode='42501'; end if;
 used:=coalesce((route_row.payload->>'assignedStudents')::bigint,0);
 if p_vehicle is not null then
  select * into veh from public.transport_vehicles
   where id=p_vehicle and school_id=a.school_id and session_id=a.session_id;
  if not found then raise exception 'Vehicle is outside the current school and session' using errcode='42501'; end if;
  if veh.payload->>'status'<>'ACTIVE' then raise exception 'Vehicle is not active' using errcode='23514'; end if;
  if coalesce((veh.payload->>'seatingCapacity')::bigint,0)<used then
   raise exception 'Vehicle seating capacity is below the % students already assigned', used using errcode='23514'; end if;
 end if;
 if p_driver is not null then
  select * into drv from public.transport_staff
   where id=p_driver and school_id=a.school_id and session_id=a.session_id;
  if not found then raise exception 'Driver is outside the current school and session' using errcode='42501'; end if;
  if drv.payload->>'staffRole'<>'DRIVER' then raise exception 'The selected driver is not a driver' using errcode='23514'; end if;
  if drv.payload->>'status'<>'ACTIVE' then raise exception 'The selected driver is not active' using errcode='23514'; end if;
 end if;
 if p_attendant is not null then
  select * into att from public.transport_staff
   where id=p_attendant and school_id=a.school_id and session_id=a.session_id;
  if not found then raise exception 'Attendant is outside the current school and session' using errcode='42501'; end if;
  if att.payload->>'staffRole'<>'ATTENDANT' then raise exception 'The selected attendant is not an attendant' using errcode='23514'; end if;
  if att.payload->>'status'<>'ACTIVE' then raise exception 'The selected attendant is not active' using errcode='23514'; end if;
 end if;
 before:=route_row.payload;
 if p_vehicle is null and p_driver is null and p_attendant is null then
  delete from public.transport_route_crew where school_id=a.school_id and session_id=a.session_id and route_id=p_route;
 else
  insert into public.transport_route_crew(school_id,session_id,route_id,vehicle_id,driver_id,attendant_id,assigned_by)
   values(a.school_id,a.session_id,p_route,p_vehicle,p_driver,p_attendant,a.id)
  on conflict(school_id,session_id,route_id) do update set vehicle_id=excluded.vehicle_id,driver_id=excluded.driver_id,
   attendant_id=excluded.attendant_id,assigned_at=now(),assigned_by=excluded.assigned_by;
 end if;
 snap:=jsonb_build_object('vehicleNumber',coalesce(veh.payload->>'vehicleNumber',''),
  'driverName',coalesce(drv.payload->>'name',''),'driverPhone',coalesce(drv.payload->>'phone',''));
 if p_attendant is not null then snap:=snap||jsonb_build_object('attendantName',att.payload->>'name');
 else snap:=snap||jsonb_build_object('attendantName',null); end if;
 update public.transport_routes set payload=payload||snap
  where id=route_row.id and school_id=a.school_id and session_id=a.session_id returning payload into after;
 perform erp_private.revise(a,'transport_routes',p_route,'ASSIGN',before,after,why);
 return jsonb_build_object('route_id',p_route,'vehicle_id',p_vehicle,'driver_id',p_driver,'attendant_id',p_attendant);
end $$;
revoke all on function public.set_route_crew(text,text,text,text,text) from public,anon;
grant execute on function public.set_route_crew(text,text,text,text,text) to authenticated;

commit;
