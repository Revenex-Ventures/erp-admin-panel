import assert from 'node:assert/strict';
import { startPg, IDS, SCHOOL, SESSION } from './lib/pgharness.mjs';
const db = await startPg();
const slot = {dayOfWeek:'Tuesday', periodNumber:2, startTime:'10:00', endTime:'10:45', subject:'Physics', teacherName:'Teacher A'};
const add = (actor,id,payload=slot,section='demo_10a',aal='aal2') =>
  db.asUser(actor, 'insert into timetables(id,school_id,session_id,section_id,payload) values($1,$2,$3,$4,$5)',
    [id,SCHOOL,SESSION,section,payload],{aal});
const read = actor => db.asUser(actor, "select payload from timetables where id='check_slot'");
const edit = actor => db.asUser(actor, "update timetables set payload=$1 where id='check_slot' returning id",[{...slot,dayOfWeek:'Wednesday'}]);
const remove = actor => db.asUser(actor, "delete from timetables where id='check_slot' returning id");
try {
  await add(IDS.admin,'check_slot');
  for (const actor of [IDS.teacher,IDS.principal,IDS.student,IDS.parent]) {
    assert.equal((await read(actor))[0].payload.subject,'Physics');
    await assert.rejects(add(actor,'blocked',{...slot,dayOfWeek:'Friday'}),{code:'42501'});
    assert.deepEqual(await edit(actor),[]);
    assert.deepEqual(await remove(actor),[]);
  }
  await assert.rejects(add(IDS.admin,'no_mfa',{...slot,dayOfWeek:'Saturday'},'demo_10a','aal1'),{code:'42501'});
  await db.q("insert into sections values('demo_10b',$1,$2,'demo_class10','B')",[SCHOOL,SESSION]);
  await assert.rejects(add(IDS.admin,'teacher_overlap',{...slot,teacherName:' teacher a '},'demo_10b'),{code:'23514'});
  await assert.rejects(add(IDS.admin,'section_overlap',{...slot,teacherName:'B',periodNumber:3}),{code:'23514'});
  assert.equal((await edit(IDS.admin)).length,1);
  assert.equal((await read(IDS.student))[0].payload.dayOfWeek,'Wednesday');
  const race = await Promise.allSettled([add(IDS.admin,'race_1'),add(IDS.admin,'race_2')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(race.find(r=>r.status==='rejected').reason.code,'23514');
  assert.equal((await remove(IDS.admin)).length,1);
  assert.deepEqual(await read(IDS.parent),[]);
  console.log('PASS timetable role matrix, reads, moves, overlap, concurrent writes and deletion');
} finally { await db.stop(); }
