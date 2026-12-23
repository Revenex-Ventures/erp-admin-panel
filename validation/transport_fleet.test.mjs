import { startPg, IDS, SCHOOL } from './lib/pgharness.mjs';
import { check, rejectsWith, finish } from './lib/harness.mjs';

const { q, asUser, stop } = await startPg();
try {
  const linked = (await q("select student_id from public.parent_student_links where parent_id=$1 and school_id=$2 limit 1", [IDS.parent, SCHOOL]))[0].student_id;

  // A route that already records two reserved seats (legacy route payload) so the
  // vehicle capacity check has a real "seats in use" value to compare against.
  const route = (await asUser(IDS.admin,
    "select public.save_catalog_record('transport_routes',null,$1::jsonb,'') r", [
      JSON.stringify({ routeNumber: 'Fleet-A', routeName: 'Fleet A', totalCapacity: 5, assignedStudents: 2, stops: ['Synthetic stop'] }),
    ]))[0].r.id;
  await asUser(IDS.admin, 'select public.assign_student_transport($1,$2,$3,$4)', [linked, route, null, 'Synthetic fleet allocation'], { aal: 'aal2' });

  const saveVehicle = (id, payload, actor = IDS.admin, aal = 'aal2') => asUser(actor,
    'select public.save_transport_vehicle($1,$2::jsonb,$3) r', [id, JSON.stringify(payload), ''], { aal });
  const saveStaff = (id, payload, actor = IDS.admin, aal = 'aal2') => asUser(actor,
    'select public.save_transport_staff($1,$2::jsonb,$3) r', [id, JSON.stringify(payload), ''], { aal });
  const setCrew = (veh, drv, att, reason = 'Synthetic crew assignment', actor = IDS.admin, aal = 'aal2') => asUser(actor,
    'select public.set_route_crew($1,$2,$3,$4,$5) r', [route, veh, drv, att, reason], { aal });
  const routePayload = async () => (await q("select payload from public.transport_routes where id=$1", [route]))[0].payload;

  // Authorization boundary for fleet writes.
  await rejectsWith(saveVehicle(null, { vehicleNumber: 'KA-01-PARENT', seatingCapacity: 30 }, IDS.parent), '42501', 'a parent cannot create a vehicle');
  await rejectsWith(saveVehicle(null, { vehicleNumber: 'KA-01-AAL1', seatingCapacity: 30 }, IDS.admin, 'aal1'), '42501', 'vehicle creation requires an AAL2 session');

  // A vehicle below the seats already in use cannot serve the route.
  const small = (await saveVehicle(null, { vehicleNumber: 'KA-01-AA-0001', seatingCapacity: 2 }))[0].r;
  await rejectsWith(setCrew(small.id, null, null), '23514', 'a vehicle smaller than the seats in use is refused');

  // A duplicate vehicle number is refused inside the same school and session.
  await rejectsWith(saveVehicle(null, { vehicleNumber: 'ka-01-aa-0001', seatingCapacity: 40 }), '23514', 'vehicle numbers are unique per school and session');

  const vehicle = (await saveVehicle(null, {
    vehicleNumber: 'KA-01-BB-0002', registrationNumber: 'KA01BB0002', makeModel: 'Synthetic Bus',
    seatingCapacity: 5, insuranceExpiry: '2027-01-31', fitnessExpiry: '2027-02-28',
  }))[0].r;
  check(vehicle.payload.seatingCapacity === 5 && vehicle.payload.status === 'ACTIVE', 'a vehicle is created with a default ACTIVE status');
  await rejectsWith(saveVehicle(vehicle.id, { vehicleNumber: 'KA-01-BB-0002', seatingCapacity: 5, insuranceExpiry: '31-01-2027' }), '23514', 'document dates must be real ISO dates');

  const driver = (await saveStaff(null, { name: 'Synthetic Driver', staffRole: 'DRIVER', phone: '+91 90000 00000', licenseNumber: 'DL-0001', licenseExpiry: '2027-03-31' }))[0].r;
  const attendant = (await saveStaff(null, { name: 'Synthetic Attendant', staffRole: 'ATTENDANT' }))[0].r;
  check(driver.payload.staffRole === 'DRIVER' && attendant.payload.staffRole === 'ATTENDANT', 'drivers and attendants are stored with their role');

  // Role guard.
  await rejectsWith(setCrew(vehicle.id, attendant.id, null), '23514', 'an attendant cannot be assigned as the driver');

  // Correct assignment refreshes the route snapshot used by the Android parent read.
  const crew = (await setCrew(vehicle.id, driver.id, attendant.id))[0].r;
  check(crew.vehicle_id === vehicle.id && crew.driver_id === driver.id && crew.attendant_id === attendant.id, 'the route crew is stored');
  let snapshot = await routePayload();
  check(snapshot.vehicleNumber === 'KA-01-BB-0002' && snapshot.driverName === 'Synthetic Driver' && snapshot.driverPhone === '+91 90000 00000' && snapshot.attendantName === 'Synthetic Attendant',
    'the legacy route payload reflects the assigned crew');
  const parentView = (await asUser(IDS.parent, 'select public.child_transport($1) r', [linked]))[0].r;
  check(parentView.routeNumber === 'Fleet-A' && parentView.vehicleNumber === 'KA-01-BB-0002', 'the linked parent sees the assigned vehicle on the same route');

  // Lifecycle guards while in use.
  await rejectsWith(saveVehicle(vehicle.id, { vehicleNumber: 'KA-01-BB-0002', seatingCapacity: 5, status: 'RETIRED' }), '23514', 'a route-assigned vehicle cannot be retired');
  await rejectsWith(saveStaff(driver.id, { name: 'Synthetic Driver', staffRole: 'ATTENDANT', phone: '+91 90000 00000', licenseNumber: 'DL-0001', licenseExpiry: '2027-03-31' }), '23514', 'a route-assigned driver cannot change role');
  await rejectsWith(saveVehicle(vehicle.id, { vehicleNumber: 'KA-01-BB-0002', seatingCapacity: 2 }), '23514', 'an assigned vehicle cannot be shrunk below the seats in use');

  // A vehicle/staff member in use cannot be removed; the route must be released first.
  await rejectsWith(asUser(IDS.admin, 'select public.delete_transport_vehicle($1,$2)', [vehicle.id, 'Synthetic removal'], { aal: 'aal2' }), '23514', 'an assigned vehicle cannot be removed');
  await rejectsWith(asUser(IDS.admin, 'select public.delete_transport_staff($1,$2)', [driver.id, 'Synthetic removal'], { aal: 'aal2' }), '23514', 'an assigned driver cannot be removed');

  // A vehicle from another school is not reachable through the RPC.
  await q("insert into public.schools(id,name) values('other_school','Other School') on conflict do nothing");
  await q("insert into public.academic_sessions(id,school_id,name) values('other_session','other_school','Other Session') on conflict do nothing");
  await q(`insert into public.transport_vehicles(school_id,session_id,id,payload)
    values('other_school','other_session','veh_foreign', $1::jsonb)`,
    [JSON.stringify({ vehicleNumber: 'FOREIGN-1', seatingCapacity: 60, status: 'ACTIVE' })]);
  await rejectsWith(setCrew('veh_foreign', null, null), '42501', 'a foreign-school vehicle cannot be assigned');

  const assignments = Number((await q("select count(*) c from public.record_revisions where table_name='transport_routes' and action='ASSIGN' and record_id=$1", [route]))[0].c);
  check(assignments === 1, 'one crew assignment writes one audited revision');

  // Registry edits refresh every assigned route, including the Parent adapter.
  await saveVehicle(vehicle.id, { vehicleNumber: 'KA-01-UPDATED', seatingCapacity: 3 });
  check((await routePayload()).vehicleNumber === 'KA-01-UPDATED', 'vehicle edits refresh the assigned route snapshot');
  await saveStaff(driver.id, { name: 'Updated Driver', staffRole: 'DRIVER', phone: '+91 91111 11111' });
  check((await routePayload()).driverName === 'Updated Driver', 'driver edits refresh the assigned route snapshot');
  check((await asUser(IDS.parent, 'select public.child_transport($1) r', [linked]))[0].r.vehicleNumber === 'KA-01-UPDATED', 'Parent immediately reads the updated vehicle');
  const payload = await routePayload();
  await rejectsWith(asUser(IDS.admin, "select public.save_catalog_record('transport_routes',$1,$2::jsonb,'Capacity regression')", [route, JSON.stringify({ ...payload, assignedStudents: 4 })], { aal: 'aal2' }), '23514', 'route edits cannot exceed the assigned vehicle capacity');
  const student = (await q('select * from public.students where id=$1', [linked]))[0];
  await q('insert into public.students(id,school_id,session_id,section_id,payload) values($1,$2,$3,$4,$5)', ['fleet_extra_student',student.school_id,student.session_id,student.section_id,JSON.stringify({ ...student.payload, admissionNumber: "FLEET-EXTRA-UNIQUE" })]);
  await rejectsWith(asUser(IDS.admin, 'select public.assign_student_transport($1,$2,null,$3)', ['fleet_extra_student',route,'Vehicle capacity regression'], { aal: 'aal2' }), '23514', 'later student allocation cannot exceed vehicle capacity');
  check((await q('select count(*) n from public.transport_allocations where student_id=$1', ['fleet_extra_student']))[0].n === '0', 'rejected allocation rolls back its linked row');
  const duplicate = await Promise.allSettled([
    saveVehicle(null, { vehicleNumber: 'CONCURRENT-BUS', seatingCapacity: 20 }),
    saveVehicle(null, { vehicleNumber: 'concurrent-bus', seatingCapacity: 20 }),
  ]);
  check(duplicate.filter(r => r.status === 'fulfilled').length === 1, 'concurrent duplicate vehicle requests create exactly one vehicle');
  const retired = (await saveVehicle(null, { vehicleNumber: 'RACE-BUS', seatingCapacity: 5 }))[0].r;
  const race = await Promise.allSettled([
    setCrew(retired.id, driver.id, attendant.id),
    saveVehicle(retired.id, { vehicleNumber: 'RACE-BUS', seatingCapacity: 5, status: 'RETIRED' }),
  ]);
  check(race.some(r => r.status === 'fulfilled') && race.some(r => r.status === 'rejected'), 'assignment and retirement serialize with one conflicting operation refused');
  const invalid = (await q("select count(*) n from public.transport_route_crew c join public.transport_vehicles v using(school_id,session_id) where c.vehicle_id=v.id and v.payload->>'status'<>'ACTIVE'"))[0].n;
  check(invalid === '0', 'concurrent retirement cannot leave an inactive assigned vehicle');

  // Releasing the crew clears the snapshot and lets both records be removed.
  await setCrew(null, null, null, 'Release synthetic crew');
  snapshot = await routePayload();
  check(snapshot.vehicleNumber === '' && snapshot.driverName === '' && snapshot.attendantName === null, 'releasing the crew clears the route snapshot');
  await asUser(IDS.admin, 'select public.delete_transport_vehicle($1,$2)', [vehicle.id, 'Synthetic cleanup'], { aal: 'aal2' });
  await asUser(IDS.admin, 'select public.delete_transport_staff($1,$2)', [driver.id, 'Synthetic cleanup'], { aal: 'aal2' });
  await asUser(IDS.admin, 'select public.delete_transport_staff($1,$2)', [attendant.id, 'Synthetic cleanup'], { aal: 'aal2' });
  check((await q('select count(*) c from public.transport_vehicles where id=$1', [vehicle.id]))[0].c === '0', 'an unassigned vehicle can be removed');
  check((await q('select count(*) c from public.transport_staff where id=$1', [driver.id]))[0].c === '0', 'an unassigned driver can be removed');
} finally {
  await stop();
}
finish('transport fleet registry');
