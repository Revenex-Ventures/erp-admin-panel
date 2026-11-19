import { useAuth } from '../auth';
import * as api from '../api';
import { Card, ErrorBox, Spinner, Stat, useAsync } from '../components/ui';

export default function School() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const school = useAsync(() => api.getSchool(ctx.schoolId), [ctx.schoolId]);
  const students = useAsync(() => api.listStudents(ctx), [ctx.schoolId, ctx.sessionId]);
  const teachers = useAsync(() => api.listTeachers(ctx), [ctx.schoolId, ctx.sessionId]);
  const classes = useAsync(() => api.listClasses(ctx), [ctx.schoolId, ctx.sessionId]);
  const sections = useAsync(() => api.listSections(ctx), [ctx.schoolId, ctx.sessionId]);

  if (school.loading || students.loading || teachers.loading || classes.loading || sections.loading) return <Spinner />;
  if (school.error) return <ErrorBox message={school.error} />;
  if (!school.data) return <ErrorBox message="School record not found" />;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          School identity and scale for this panel. Edit the school profile under Settings.
        </div>
      </div>

      <Card title={school.data.name}>
        <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
          School ID: {school.data.id} · Session: {ctx.sessionId}
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Stat k="Students" v={students.data?.length ?? 0} />
          <Stat k="Teachers" v={teachers.data?.length ?? 0} />
          <Stat k="Classes" v={classes.data?.length ?? 0} />
          <Stat k="Sections" v={sections.data?.length ?? 0} />
        </div>
      </Card>
    </div>
  );
}
