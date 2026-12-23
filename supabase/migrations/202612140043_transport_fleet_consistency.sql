begin;
-- Serialize transport mutations before row locks, including legacy catalog and allocation RPCs.
-- One transaction advisory lock prioritizes consistency across shared vehicles and crews.
-- Existing rows and financial contracts are preserved. Load acceptance remains required.
create unique index transport_vehicle_number_unique on public.transport_vehicles
 (school_id,session_id,lower(btrim(payload->>'vehicleNumber')));
create or replace function public.save_transport_vehicle(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_vehicles; res public.transport_vehicles;
 clean jsonb; rid text; vnum text; cap bigint; stat text; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
create or replace function public.delete_transport_vehicle(p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_vehicles; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
create or replace function public.save_transport_staff(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_staff; res public.transport_staff;
 clean jsonb; rid text; nm text; kind text; stat text; phone text; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
create or replace function public.delete_transport_staff(p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.transport_staff; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
create or replace function public.set_route_crew(p_route text, p_vehicle text, p_driver text, p_attendant text, p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.profiles; route_row public.transport_routes; veh public.transport_vehicles;
 drv public.transport_staff; att public.transport_staff; before jsonb; after jsonb; snap jsonb; why text; used bigint;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
create or replace function public.assign_student_transport(p_student text, p_route text, p_expected_route text, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor public.profiles;
 previous text;
 route_row public.transport_routes;
 seats integer;
 reason text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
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
  raise exception 'Transport allocation changed. Refresh before retrying.' using errcode='PT409';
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
end $function$;
create or replace function public.save_catalog_record(p_table text, p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old jsonb; clean jsonb; rid text; res jsonb; prefix text; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
 a:=erp_private.admissions_actor();
 if p_table not in ('events','library_books','inventory','transport_routes') then raise exception 'Unknown record type' using errcode='23514'; end if;
 prefix:=case p_table when 'events' then 'evt_' when 'library_books' then 'book_' when 'inventory' then 'inv_' else 'route_' end;
 if p_id is not null and btrim(p_id)<>'' then
  execute format('select payload from public.%I where id=$1 and school_id=$2 and session_id=$3 for update',p_table) into old using p_id,a.school_id,a.session_id;
  if old is null then raise exception 'Record not found' using errcode='P0002'; end if;
  why:=coalesce(p_reason,'');
  clean:=erp_private.clean_catalog(p_table,p_payload,old);
  rid:=p_id;
  clean:=clean||jsonb_build_object('id',rid,'schoolId',a.school_id);
  execute format('update public.%I set payload=$1 where id=$2 and school_id=$3 and session_id=$4 returning payload',p_table) into res using clean,rid,a.school_id,a.session_id;
  perform erp_private.revise(a,p_table,rid,'UPDATE',old,res,why);
 else
  clean:=erp_private.clean_catalog(p_table,p_payload,null);
  rid:=prefix||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  clean:=clean||jsonb_build_object('id',rid,'schoolId',a.school_id);
  execute format('insert into public.%I(id,school_id,session_id,owner_id,payload) values ($1,$2,$3,$4,$5) returning payload',p_table) into res using rid,a.school_id,a.session_id,a.id,clean;
  perform erp_private.revise(a,p_table,rid,'CREATE',null,res,coalesce(p_reason,''));
 end if;
 return jsonb_build_object('id',rid,'payload',res);
end $$;
create or replace function public.delete_catalog_record(p_table text, p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old jsonb; why text;
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
 a:=erp_private.admissions_actor();
 if p_table not in ('events','library_books','inventory','transport_routes') then raise exception 'Unknown record type' using errcode='23514'; end if;
 why:=erp_private.need_reason(p_reason,'remove a record');
 execute format('select payload from public.%I where id=$1 and school_id=$2 and session_id=$3 for update',p_table) into old using p_id,a.school_id,a.session_id;
 if old is null then raise exception 'Record not found' using errcode='P0002'; end if;
 if p_table='library_books' and (coalesce((old->>'availableCopies')::bigint,0)<coalesce((old->>'totalCopies')::bigint,0)) then
  raise exception 'Some copies are still issued. Return them before removing the book' using errcode='23514'; end if;
 if p_table='transport_routes' and coalesce((old->>'assignedStudents')::bigint,0)>0 then
  raise exception 'Students are assigned to this route. Reassign them before removing it' using errcode='23514'; end if;
 execute format('delete from public.%I where id=$1 and school_id=$2 and session_id=$3',p_table) using p_id,a.school_id,a.session_id;
 perform erp_private.revise(a,p_table,p_id,'DELETE',old,null,why);
end $$;

create function erp_private.fleet_write_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(7140043);
 return null;
end $$;
revoke all on function erp_private.fleet_write_lock() from public,anon,authenticated;
create trigger fleet_write_lock before insert or update or delete on public.transport_routes for each statement execute function erp_private.fleet_write_lock();
create trigger fleet_write_lock before insert or update or delete on public.transport_allocations for each statement execute function erp_private.fleet_write_lock();
create trigger fleet_write_lock before insert or update or delete on public.transport_vehicles for each statement execute function erp_private.fleet_write_lock();
create trigger fleet_write_lock before insert or update or delete on public.transport_staff for each statement execute function erp_private.fleet_write_lock();
create trigger fleet_write_lock before insert or update or delete on public.transport_route_crew for each statement execute function erp_private.fleet_write_lock();

-- Derive legacy display fields from authoritative registry rows on every route edit.
create function erp_private.fleet_route_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare crew public.transport_route_crew; vehicle public.transport_vehicles;
 driver public.transport_staff; attendant public.transport_staff;
begin
 select * into crew from public.transport_route_crew where
 (school_id,session_id,route_id)=(new.school_id,new.session_id,new.id);
 if not found then return new; end if;
 if crew.vehicle_id is not null then
  select * into vehicle from public.transport_vehicles where
   (school_id,session_id,id)=(new.school_id,new.session_id,crew.vehicle_id);
  if vehicle.payload->>'status' is distinct from 'ACTIVE' or
   coalesce((new.payload->>'assignedStudents')::bigint,0)>(vehicle.payload->>'seatingCapacity')::bigint then
   raise exception 'Assigned vehicle is inactive or has insufficient seats' using errcode='23514';
  end if;
 end if;
 select * into driver from public.transport_staff where (school_id,session_id,id)=(new.school_id,new.session_id,crew.driver_id);
 select * into attendant from public.transport_staff where (school_id,session_id,id)=(new.school_id,new.session_id,crew.attendant_id);
 new.payload:=new.payload||jsonb_build_object('vehicleNumber',coalesce(vehicle.payload->>'vehicleNumber',''),
  'driverName',coalesce(driver.payload->>'name',''),'driverPhone',coalesce(driver.payload->>'phone',''),
  'attendantName',attendant.payload->>'name');
 return new;
end $$;
revoke all on function erp_private.fleet_route_guard() from public,anon,authenticated;
create trigger fleet_route_guard before update of payload on public.transport_routes for each row execute function erp_private.fleet_route_guard();

create function erp_private.fleet_refresh_routes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.transport_routes r set payload=r.payload
 where r.school_id=new.school_id and r.session_id=new.session_id and exists(
  select 1 from public.transport_route_crew c where
   (c.school_id,c.session_id,c.route_id)=(r.school_id,r.session_id,r.id) and
   ((tg_table_name='transport_vehicles' and c.vehicle_id=new.id) or
    (tg_table_name='transport_staff' and (c.driver_id=new.id or c.attendant_id=new.id))));
 return new;
end $$;
revoke all on function erp_private.fleet_refresh_routes() from public,anon,authenticated;
create trigger fleet_refresh_routes after update of payload on public.transport_vehicles for each row execute function erp_private.fleet_refresh_routes();
create trigger fleet_refresh_routes after update of payload on public.transport_staff for each row execute function erp_private.fleet_refresh_routes();
commit;
