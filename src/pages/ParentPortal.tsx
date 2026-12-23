import { useState, type ReactNode } from 'react';
import * as api from '../api';
import { useAuth } from '../auth';
import { Card, Empty, ErrorBox, Field, Pager, Spinner, rupees, useAsync } from '../components/ui';
import type { Assignment, AttendanceRow, ErpNotification, FeeRecord, FeeTransaction, MarkRow, Student, StudyMaterial, Timetable } from '../types';

function SchoolList({ title, loading, error, entries, note }: {
  title: string;
  loading: boolean;
  error: string | null;
  entries: { id: string; content: ReactNode }[];
  note?: ReactNode;
}) {
  return (
    <Card title={title}>
      {note && <p className="muted">{note}</p>}
      {error ? <ErrorBox message={error} /> : loading && !entries.length ? <Spinner /> : entries.length ? (
        <ul>{entries.map(({ id, content }) => <li key={id}>{content}</li>)}</ul>
      ) : <Empty>No records to display.</Empty>}
    </Card>
  );
}

function transactionLine(txn: FeeTransaction): string {
  const amount = typeof txn.amount === 'number' ? rupees(txn.amount) : null;
  const label = [txn.method, txn.reference ?? txn.transactionId ?? txn.receiptNo, txn.date, amount, txn.status]
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
  return label.join(' · ');
}

function FeeDetails({ fee }: { fee: FeeRecord['payload'] }) {
  const heads: [string, number][] = [
    ['Tuition fee', fee.tuitionFee], ['Exam fee', fee.examFee], ['Transport fee', fee.transportFee],
    ['Lab and library fee', fee.labLibraryFee], ['Discount or scholarship', fee.discountScholarship],
  ];
  const transactions = fee.transactions ?? [];
  return (
    <details>
      <summary>Fee details</summary>
      <ul>
        {heads.filter(([, amount]) => typeof amount === 'number' && amount !== 0).map(([label, amount]) => (
          <li key={label}>{label} {rupees(amount)}</li>
        ))}
      </ul>
      <p>{transactions.length ? 'Payments recorded' : 'No payments recorded yet.'}</p>
      {!!transactions.length && <ul>{transactions.map((txn, index) => (
        <li key={typeof txn.id === 'string' ? txn.id
          : typeof txn.transactionId === 'string' ? txn.transactionId
            : typeof txn.receiptNo === 'string' ? txn.receiptNo : String(index)}>{transactionLine(txn)}</li>
      ))}</ul>}
      {fee.scholarshipName && <p className="muted">{fee.scholarshipName}</p>}
    </details>
  );
}

function Attachment({ reference }: { reference: unknown }) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  if (typeof reference !== 'string' || !reference.startsWith('supabase://erp-documents/')) return null;
  async function download(path: string) {
    setBusy(true);
    setError(false);
    try {
      const link = await api.getSharedDocumentLink(path);
      window.location.assign(link);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {' '}<button className="btn small" disabled={busy} onClick={() => void download(reference)}>Download document</button>
      {error && <ErrorBox message="The document is unavailable or you no longer have access." />}
    </>
  );
}

function ChildRecords({ child, ctx }: { child: Student; ctx: api.Ctx }) {
  const [page, setPage] = useState(0);
  const limit = 25;
  const { id, section_id: section } = child;
  const attendance = useAsync(() => api.listPage<AttendanceRow>('attendance', ctx, {
    page, pageSize: limit, eq: { student_id: id }, order: { column: 'attendance_date', ascending: false },
  }), [id, page]);
  const timetable = useAsync(() => api.listPage<Timetable>('timetables', ctx, {
    page: 0, pageSize: 100, eq: { section_id: section }, order: { column: 'id' },
  }), [id, section]);
  const homework = useAsync(() => api.listPage<Assignment>('assignments', ctx, {
    page: 0, pageSize: 100, eq: { section_id: section }, order: { column: 'payload->>assignedDate', ascending: false },
  }), [id, section]);
  const materials = useAsync(() => api.listPage<StudyMaterial>('study_materials', ctx, {
    page: 0, pageSize: 100, eq: { section_id: section }, order: { column: 'id' },
  }), [id, section]);
  const results = useAsync(() => api.listPage<MarkRow>('marks', ctx, {
    page: 0, pageSize: 100, eq: { student_id: id, published: true }, order: { column: 'id' },
  }), [id]);
  const fees = useAsync(() => api.listPage<FeeRecord>('fee_records', ctx, {
    page: 0, pageSize: 100, eq: { student_id: id }, order: { column: 'id' },
  }), [id]);
  const transport = useAsync(() => api.childTransport(id), [id]);
  const receipts = useAsync(() => api.listChildReceipts(ctx, id), [id]);

  return (
    <>
      <Card title={child.payload.name}>
        <p>Class {child.payload.classGrade}-{child.payload.division} Â· Admission {child.payload.admissionNumber}</p>
      </Card>
      <SchoolList title="Transport" {...transport} entries={transport.data ? [{
        id: child.id,
        content: <>{transport.data.routeNumber} · {transport.data.routeName} · {transport.data.vehicleNumber}
          {transport.data.pickupStartTime && <> · Pickup starts {transport.data.pickupStartTime}</>}
          {!!transport.data.stops?.length && <p>{transport.data.stops.join(' → ')}</p>}</>,
      }] : []} />
      <SchoolList title="Attendance history" {...attendance} entries={(attendance.data?.rows ?? []).map(row => ({
        id: row.id, content: <>{row.attendance_date} Â· {row.session_slot} Â· {row.status}</>,
      }))} />
      {!!attendance.data?.total && <Pager page={page} pageSize={limit} total={attendance.data.total} onPage={setPage} />}
      <SchoolList title="Timetable" {...timetable} entries={(timetable.data?.rows ?? []).map(({ id, payload }) => ({
        id, content: <>{payload.dayOfWeek} Â· {payload.startTime}â€“{payload.endTime} Â· {payload.subject}</>,
      }))} />
      <SchoolList title="Homework and assignments" {...homework} entries={(homework.data?.rows ?? []).map(({ id, payload }) => ({
        id, content: <><strong>{payload.title}</strong> Â· {payload.subject}{payload.dueDate && <> Â· Due {payload.dueDate}</>}
          {payload.instructions && <p>{payload.instructions}</p>}<Attachment reference={payload.attachmentUrl} /></>,
      }))} />
      <SchoolList title="Study materials" {...materials} entries={(materials.data?.rows ?? []).map(({ id, payload }) => ({
        id, content: <>{payload.title} Â· {payload.subject}<Attachment reference={payload.attachmentUrl} /></>,
      }))} />
      <SchoolList title="Published results" {...results} entries={(results.data?.rows ?? []).filter(row => row.published).map(row => ({
        id: row.id, content: <>{row.term} Â· {row.subject} Â· {row.obtained}/{row.maximum}
          <Attachment reference={row.payload.checkedPaperUrl} /></>,
      }))} />
      <SchoolList title="Fee balances" {...fees} note="Pay at the school office or in the Revenex app." entries={(fees.data?.rows ?? []).map(({ id, payload }) => {
        const due = Math.max(0, payload.totalFee - payload.paidAmount);
        return {
          id, content: <>Billed {rupees(payload.totalFee)} · Paid {rupees(payload.paidAmount)} · Due {
            rupees(due)}{payload.dueDate && <> · {payload.dueDate}</>}{payload.status && <> · {payload.status}</>}
            {due > 0 && <span className="muted"> · Outstanding</span>}
            <FeeDetails fee={payload} /></>,
        };
      })} />
      <SchoolList title="Online receipts" {...receipts} entries={(receipts.data ?? []).map(row => ({
        id: row.id, content: <>{row.receipt_no} Â· {rupees(row.amount)} Â· {row.created_at.slice(0, 10)}</>,
      }))} />
    </>
  );
}

export default function ParentPortal() {
  const { profile } = useAuth();
  const parentId = profile!.id;
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [selected, setSelected] = useState('');
  const children = useAsync(() => api.listLinkedChildren(ctx, parentId), [parentId, ctx.schoolId, ctx.sessionId]);
  const notices = useAsync(() => api.listNotices(ctx), [parentId, ctx.schoolId, ctx.sessionId]);
  const inbox = useAsync(() => api.listPage<ErpNotification>('notifications', ctx, {
    page: 0, pageSize: 100, eq: { recipient_id: parentId }, order: { column: 'created_at', ascending: false },
  }), [parentId, ctx.schoolId, ctx.sessionId]);
  const available = children.data ?? [];
  const child = available.find(row => row.id === selected) ?? available[0];
  return (
    <>
      {children.error ? <ErrorBox message={children.error} /> : children.loading && !available.length ? <Spinner /> : child ? (
        <>
          <Field label="Child">
            <select value={child.id} onChange={(event) => setSelected(event.target.value)}>
              {available.map(row => <option key={row.id} value={row.id}>{row.payload.name}</option>)}
            </select>
          </Field>
          <ChildRecords key={child.id} child={child} ctx={ctx} />
        </>
      ) : <Empty>No children are linked to this account. Contact your school office.</Empty>}
      <SchoolList title="Announcements" {...notices} entries={(notices.data ?? []).map(row => ({
        id: row.id, content: <><strong>{row.payload.title}</strong><p>{row.payload.content}</p></>,
      }))} />
      <SchoolList title="Inbox" {...inbox} entries={(inbox.data?.rows ?? []).map(row => ({
        id: row.id, content: <><strong>{row.title}</strong><p>{row.message}</p></>,
      }))} />
    </>
  );
}
