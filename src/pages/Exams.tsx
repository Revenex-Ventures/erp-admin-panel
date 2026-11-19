import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Pill, Spinner, useAsync } from '../components/ui';

export default function Exams() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const exams = useAsync(() => api.listExams(ctx), [ctx.schoolId, ctx.sessionId]);
  const marks = useAsync(() => api.listMarks(ctx), [ctx.schoolId, ctx.sessionId]);
  const students = useAsync(() => api.listStudents(ctx), [ctx.schoolId, ctx.sessionId]);

  if (exams.loading || marks.loading || students.loading) return <Spinner />;
  if (exams.error || !exams.data) return <ErrorBox message={exams.error ?? 'Failed to load exams'} />;
  if (marks.error || !marks.data) return <ErrorBox message={marks.error ?? 'Failed to load marks'} />;

  const examList = exams.data;
  const markList = marks.data;
  const studentName = new Map((students.data ?? []).map((st) => [st.id, st.payload.name ?? st.id]));
  const published = markList.filter((m) => m.published).length;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Exam schedules and gradebook marks as recorded in the app. Mark publishing happens in the teacher app.
        </div>
      </div>

      <Card title={`Exam schedule (${examList.length})`}>
        {examList.length === 0 ? <Empty>No exams scheduled.</Empty> : (
          <table className="data">
            <thead><tr><th>Exam</th><th>Subject</th><th>Class</th><th>Date</th></tr></thead>
            <tbody>
              {examList.map((e) => (
                <tr key={e.id}>
                  <td>{e.payload.title ?? e.id}</td>
                  <td>{e.payload.subject ?? '-'}</td>
                  <td>{e.payload.classGrade ?? '-'}{e.payload.division ? ` ${e.payload.division}` : ''}</td>
                  <td>{e.payload.examDate ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title={`Marks (${markList.length} recorded, ${published} published)`}>
        {markList.length === 0 ? <Empty>No marks recorded.</Empty> : (
          <table className="data">
            <thead><tr><th>Student</th><th>Term</th><th>Subject</th><th style={{ textAlign: 'right' }}>Score</th><th>Status</th></tr></thead>
            <tbody>
              {markList.map((m) => (
                <tr key={m.id}>
                  <td>{studentName.get(m.student_id) ?? m.student_id}</td>
                  <td>{m.term}</td>
                  <td>{m.subject}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{m.obtained}/{m.maximum}</td>
                  <td>{m.published ? <Pill tone="ok">PUBLISHED</Pill> : <Pill tone="warn">PENDING</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
