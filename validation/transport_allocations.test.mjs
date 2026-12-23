import { startPg, IDS, SCHOOL } from './lib/pgharness.mjs';
import { check, rejectsWith, finish } from './lib/harness.mjs';

const { q, asUser, stop } = await startPg();
try {
  const linked = (await q("select student_id from public.parent_student_links where parent_id=$1 and school_id=$2 limit 1", [IDS.parent, SCHOOL]))[0].student_id;
  const other = 'second-synthetic-transport-student';
  await q("insert into public.students(id,school_id,session_id,section_id,payload) select $1,school_id,session_id,section_id,$2::jsonb from public.students where id=$3",
    [other, JSON.stringify({ name: 'Synthetic Route Applicant' }), linked]);
  const create = async (name, seats, assigned = 0) => (await asUser(IDS.admin,
    "select public.save_catalog_record('transport_routes',null,$1::jsonb,'') r", [
      JSON.stringify({ routeNumber: name, routeName: name, totalCapacity: seats, assignedStudents: assigned, stops: ['Synthetic stop'] }),
    ]))[0].r.id;
  const first = await create('Synth-A', 2, 1);
  const second = await create('Synth-B', 1);
  const third = await create('Synth-C', 1);
  const assign = (id, route, expected = null, actor = IDS.admin, aal = 'aal2') => asUser(actor,
    'select public.assign_student_transport($1,$2,$3,$4) r', [id, route, expected, 'Synthetic school authorization'], { aal });
  const used = async id => (await q("select (payload->>'assignedStudents')::integer n from public.transport_routes where id=$1", [id]))[0].n;
  await rejectsWith(assign(linked, first, null, IDS.parent), '42501', 'a linked Parent cannot manage transport');
  await rejectsWith(assign(linked, first, null, IDS.admin, 'aal1'), '42501', 'transport changes require AAL2');
  await rejectsWith(assign(linked, 'foreign-route'), '42501', 'the route must be inside the caller school and session');
  await assign(linked, first);
  await assign(linked, first);
  check(await used(first) === 2, 'retry does not duplicate allocation and preserves the legacy reserved seat');
  check((await asUser(IDS.parent, 'select public.child_transport($1) r', [linked]))[0].r.routeNumber === 'Synth-A', 'linked parent sees a safe route summary');
  check((await asUser(IDS.parent, 'select public.child_transport($1) r', [other]))[0].r === null, 'another student route is not returned');
  await rejectsWith(assign(other, first), '23514', 'a full route refuses additional allocations');
  await rejectsWith(assign(linked, second), 'PT409', 'a stale expected allocation cannot move an existing rider');
  await assign(linked, second, first);
  check(await used(first) === 1 && await used(second) === 1, 'a move adjusts both routes in one transaction');
  const race = await Promise.allSettled([assign(linked, third, second), assign(other, third)]);
  check(race.filter(result => result.status === 'fulfilled').length === 1 && await used(third) === 1, 'simultaneous requests cannot overbook one available seat');
  const assigned = await q('select student_id,route_id from public.transport_allocations where route_id=$1', [third]);
  const rover = assigned[0].student_id;
  await rejectsWith(asUser(IDS.admin,
    "select public.save_catalog_record('transport_routes',$1,$2::jsonb,'')", [
      third, JSON.stringify({ routeNumber: 'Synth-C', routeName: 'Synth-C', totalCapacity: 1, assignedStudents: 0 }),
    ]), '23514', 'a route edit cannot reduce recorded use below linked seats');
  await rejectsWith(asUser(IDS.admin, "select public.delete_catalog_record('transport_routes',$1,'synthetic check')", [third]),
    '23514', 'a route with an allocated student cannot be deleted');
  await assign(rover, null, third);
  check(await used(third) === 0, 'releasing the allocation frees the seat');
  check((await q("select count(*)::int n from public.record_revisions where table_name='transport_allocations'"))[0].n === 4,
    'only committed allocation changes write revisions');
} finally {
  await stop();
}
finish('student transport allocation');
