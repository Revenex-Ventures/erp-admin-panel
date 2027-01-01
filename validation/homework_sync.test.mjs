import assert from 'node:assert/strict';
import {startPg, IDS} from './lib/pgharness.mjs';
const db = await startPg();
const {admin,teacher,student,parent} = IDS;
const inbox = async (user,title) => {
  const rows = await db.asUser(user,"select id from notifications where actionable_id='sync_work' and title=$1 and recipient_id=$2",[title,user]);
  assert.equal(rows.length,1,title);
};
try {
  await db.asUser(admin, "select write_assignment('sync_work','demo_10a',$1,current_date+7,true,0)",
    [{title:'Sync test',subject:'Mathematics',instructions:'Submit a note'}]);
  await inbox(student,'New assignment');
  assert.equal((await db.asUser(student,"select payload from assignments where id='sync_work'"))[0].payload.title,'Sync test');
  await db.asUser(student,"select submit_assignment('sync_work','','Sample answer',0)");
  await inbox(admin,'Assignment submitted');
  const [submission] = await db.asUser(teacher,"select id,note,version from assignment_submissions where assignment_id='sync_work'");
  assert.equal(submission.note,'Sample answer');
  await db.asUser(teacher,"select review_submission($1,'Correct',$2)",[submission.id,submission.version]);
  for(const user of [student,parent]) {
    await inbox(user,'Assignment feedback');
    assert.equal((await db.asUser(user,'select feedback from assignment_submissions where id=$1',[submission.id]))[0].feedback,'Correct');
  }
  console.log('PASS admin assignment, student read + submission, admin inbox, teacher review, student and parent feedback');
} finally { await db.stop(); }
