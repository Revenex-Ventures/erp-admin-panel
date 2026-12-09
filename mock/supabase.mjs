// Throwaway mock Supabase (auth + PostgREST) for local UI development of the admin panel.
// In memory, no RLS/keys/grants: it is for screens only, never proof of backend behavior.
// Backend guarantees are verified by validation/ (disposable PostgreSQL) instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'fixtures.json'), 'utf8'));
// Older fixture rows carry only the Android display date; the panel filters on record_date.
{
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (const a of fx.attendance || []) {
    const m = String(a.attendance_date ?? '').match(/^(\d{1,2}) (\w{3}) (\d{4})$/);
    if (!a.record_date && m && mon.includes(m[2])) a.record_date = `${m[3]}-${String(mon.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (a.version === undefined) a.version = 1;
  }
}
const openApproval = (session) => (fx.fee_publication_approvals || []).find((a) => a.session_id === session && !a.consumed_at && !a.revoked_at && Date.parse(a.expires_at) > Date.now());


const USER = { id: 'p1', email: 'principal@revenex.demo', aud: 'authenticated', role: 'authenticated' };
const SESSION = {
  access_token: 'mock-token', token_type: 'bearer', expires_in: 3600,
  refresh_token: 'mock-refresh', user: USER,
};

// Subset of PostgREST filtering used by the panel: eq, neq, in, is.null, ilike, or(...),
// payload->>key paths, order, limit and offset. Enough for screens; not a security model.
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
function getVal(row, key) {
  if (key.includes('->>')) { const [c, p] = key.split('->>'); return row[c]?.[p]; }
  return row[key];
}
function cond(row, key, op, val) {
  const v = getVal(row, key);
  if (op === 'eq') return String(v) === val;
  if (op === 'neq') return v !== undefined && v !== null && String(v) !== val;
  if (op === 'is') return val === 'null' ? v === undefined || v === null : v !== undefined && v !== null;
  if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(v));
  if (op === 'ilike') {
    const needle = val.replace(/^%|%$/g, '').toLowerCase();
    return String(v ?? '').toLowerCase().includes(needle);
  }
  return true;
}
function eqFilters(u) { return u; }
function applyFilters(rows, u) {
  const params = [...u.searchParams];
  return rows.filter((r) => params.every(([k, v]) => {
    if (RESERVED.has(k)) return true;
    if (k === 'or') {
      return v.replace(/^\(|\)$/g, '').split(',').some((c) => {
        const [col, op, ...rest] = c.split('.');
        const val = rest.join('.');
        return op === 'neq' ? (getVal(r, col) === undefined || getVal(r, col) === null || String(getVal(r, col)) !== val) : cond(r, col, op, val);
      });
    }
    const dot = v.indexOf('.');
    return cond(r, k, v.slice(0, dot), v.slice(dot + 1));
  }));
}
function sortAndPage(rows, u) {
  let out = rows;
  const order = u.searchParams.get('order');
  if (order) {
    const [col, dir] = order.split(/\.(?=asc$|desc$)/);
    const sign = dir === 'desc' ? -1 : 1;
    out = [...rows].sort((a, b) => {
      const x = getVal(a, col) ?? '', y = getVal(b, col) ?? '';
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sign;
    });
  }
  const offset = Number(u.searchParams.get('offset') ?? 0) || 0;
  const limit = u.searchParams.get('limit');
  const page = limit ? out.slice(offset, offset + Number(limit)) : out.slice(offset);
  return { page, total: out.length, offset };
}
function readBody(req) {
  return new Promise((res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { res(JSON.parse(b || '{}')); } catch { res(null); } }); });
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function istTodayIso() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const p = (t) => parts.find((x) => x.type === t)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')}`;
}
function isoToLabel(iso) {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, body, extra = {}) => {
    res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', ...extra });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') return send(200, {});
  if (u.pathname === '/auth/v1/token') return send(200, SESSION);
  if (u.pathname === '/auth/v1/user') return send(200, USER);

  const m = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
  if (m) {
    const table = m[1];
    const rows = (fx[table] ??= []);
    const filters = eqFilters(u);
    if (req.method === 'GET') {
      const { page, total, offset } = sortAndPage(applyFilters(rows, filters), u);
      const last = page.length ? offset + page.length - 1 : offset;
      return send(200, page, { 'content-range': page.length ? `${offset}-${last}/${total}` : `*/${total}` });
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body == null) return send(400, { message: 'bad body' });
      const items = Array.isArray(body) ? body : [body];
      const onConflict = (u.searchParams.get('on_conflict') || '').split(',').map((s) => s.trim()).filter(Boolean);
      const keyOf = (r) => onConflict.length
        ? onConflict.map((c) => String(r[c] ?? '')).join('\u0000')
        : String(r.id ?? r.school_id);
      for (const item of items) {
        const i = rows.findIndex((r) => keyOf(r) === keyOf(item));
        if (i >= 0) rows[i] = { ...rows[i], ...item };
        else rows.push(item);
      }
      return send(201, null);
    }
    if (req.method === 'PATCH') {
      const body = await readBody(req);
      if (body == null) return send(400, { message: 'bad body' });
      let n = 0;
      for (const r of applyFilters(rows, filters)) { Object.assign(r, body); n++; }
      return send(200, null);
    }
    if (req.method === 'DELETE') {
      const keep = new Set(applyFilters(rows, filters));
      fx[table] = rows.filter((r) => !keep.has(r));
      return send(200, null);
    }
    return send(405, { message: 'method' });
  }

  if ((u.pathname === '/rest/v1/rpc/review_leave' || u.pathname === '/rest/v1/rpc/decide_leave') && req.method === 'POST') {
    const body = await readBody(req);
    const id = body?.p_id ?? body?.p_leave;
    const leave = (fx.leave_requests || []).find((l) => l.id === id);
    if (!leave) return send(404, { message: 'Leave request unavailable' });
    if (!['APPROVED', 'REJECTED'].includes(body?.p_status)) return send(400, { message: 'Invalid leave decision' });
    if ((leave.payload.status ?? 'PENDING') !== 'PENDING') return send(409, { message: 'Leave already decided' });
    leave.payload.status = body.p_status;
    leave.payload.approverRemark = String(body.p_remark ?? '').trim();
    return send(200, null);
  }
  if (u.pathname === '/rest/v1/rpc/save_roll_call' && req.method === 'POST') {
    const body = await readBody(req);
    const entries = body?.p_entries;
    if (!Array.isArray(entries) || !body?.p_section || !body?.p_date || !body?.p_slot)
      return send(400, { message: 'Invalid attendance register' });
    const section = (fx.sections || []).find((s) => s.id === body.p_section);
    if (!section) return send(400, { message: 'Attendance access denied' });
    const roster = (fx.students || []).filter((s) =>
      s.section_id === body.p_section && (s.payload?.status ?? 'ACTIVE') !== 'ARCHIVED');
    if (entries.length !== roster.length || new Set(entries.map((e) => e.student_id)).size !== entries.length)
      return send(400, { message: 'Class roster changed; reload the complete register' });
    const label = isoToLabel(body.p_date);
    const saved = [];
    for (const entry of entries) {
      const pupil = roster.find((s) => s.id === entry.student_id);
      if (!pupil) return send(400, { message: 'Student outside the permitted register' });
      const prior = (fx.attendance || []).find((a) =>
        a.student_id === pupil.id && a.session_id === 'demo_2026'
        && a.session_slot === body.p_slot && (a.attendance_date ?? '') === label);
      const current = prior ? (prior.version ?? 0) : 0;
      if (Number(entry.expected_version ?? 0) !== current)
        return send(400, { message: 'Attendance changed; reload before saving' });
      const row = prior ?? {
        id: `${pupil.id}_demo_2026_${label}_${body.p_slot}`,
        school_id: 'revenex_demo', session_id: 'demo_2026', section_id: body.p_section,
        student_id: pupil.id, session_slot: body.p_slot,
      };
      row.attendance_date = label;
      row.record_date = body.p_date;
      row.status = entry.status;
      row.marked_by = 'p1';
      row.version = current + 1;
      row.payload = { studentId: pupil.id, studentName: pupil.payload?.name ?? pupil.id,
        rollNumber: pupil.payload?.rollNumber ?? 0, status: entry.status, remark: String(entry.remark ?? '') };
      if (!prior) (fx.attendance ??= []).push(row);
      saved.push(row);
    }
    return send(200, saved);
  }
  if (u.pathname === '/rest/v1/rpc/write_notice' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body?.p_id || typeof body.p_payload?.title !== 'string' || typeof body.p_payload?.content !== 'string')
      return send(400, { message: 'Invalid notice fields' });
    const prior = (fx.notices || []).find((n) => n.id === body.p_id);
    if (prior && (prior.version ?? 0) !== Number(body.p_expected_version ?? 0))
      return send(400, { message: 'Notice changed; reload before retrying' });
    const saved = {
      id: body.p_id, school_id: 'revenex_demo', session_id: 'demo_2026',
      payload: {
        id: body.p_id, title: body.p_payload.title.trim(), content: body.p_payload.content.trim(),
        category: body.p_payload.category, isImportant: !!body.p_payload.isImportant,
        publishedDate: prior?.payload?.publishedDate ?? isoToLabel(istTodayIso()),
        authorName: 'Demo Principal', authorRole: 'Principal',
        targetAudience: body.p_audience, schoolId: 'revenex_demo', sessionId: 'demo_2026',
        targetClass: '',
      },
      audience: body.p_audience, section_id: body.p_section ?? null,
      version: (prior?.version ?? 0) + 1,
    };
    if (prior) Object.assign(prior, saved); else (fx.notices ??= []).push(saved);
    return send(200, saved);
  }
  if (u.pathname === '/rest/v1/rpc/enroll_student' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body?.p_id) return send(400, { message: 'bad body' });
    fx.students.push({ id: body.p_id, school_id: 'revenex_demo', session_id: 'demo_2026', section_id: body.p_section, payload: body.p_payload });
    const total = body.p_fee_amount ?? 0;
    fx.fee_records.push({ id: `fee_${body.p_id}`, school_id: 'revenex_demo', session_id: 'demo_2026', section_id: body.p_section, student_id: body.p_id,
      payload: { id: `fee_${body.p_id}`, studentId: body.p_id, studentName: body.p_payload?.name ?? body.p_id, classGrade: body.p_payload?.classGrade ?? '', division: body.p_payload?.division ?? '',
        tuitionFee: total, examFee: 0, transportFee: 0, labLibraryFee: 0, discountScholarship: 0, totalFee: total, paidAmount: 0, status: 'PENDING', dueDate: '30 Nov 2026' } });
    return send(200, null);
  }
  if (u.pathname === '/functions/v1/inspect-document' && req.method === 'POST') return send(200, { inspection: 'FORMAT_ONLY' });
  if (u.pathname === '/functions/v1/admin-accounts' && req.method === 'POST') {
    // STUB: emulates the un-deployed edge function's wire contract so the Accounts UI can be
    // exercised locally. Does NOT create real auth users. Marked clearly in reports.
    const body = await readBody(req);
    const action = body?.action;
    if (!action) return send(400, { message: 'missing action' });
    if (action === 'create') {
      const id = 'stub_user_' + Date.now().toString(36);
      fx.profiles.push({ id, school_id: 'revenex_demo', session_id: 'demo_2026', role: body.role ?? 'TEACHER', name: body.name ?? 'Stub User', email: body.email ?? 'stub@demo', deactivated_at: null });
      return send(200, { user_id: id, role: body.role ?? 'TEACHER', email: body.email ?? 'stub@demo', temporary_password: 'Stub-Temp-1234', linked: {} });
    }
    if (action === 'reset_password') {
      const p = fx.profiles.find((r) => r.id === body.user_id);
      if (!p) return send(404, { message: 'No such account in this school.' });
      return send(200, { user_id: p.id, email: p.email, temporary_password: 'Stub-Temp-1234' });
    }
    if (action === 'set_active') {
      const p = fx.profiles.find((r) => r.id === body.user_id);
      if (!p) return send(404, { message: 'No such account in this school.' });
      p.deactivated_at = body.active ? null : new Date().toISOString();
      return send(200, { user_id: p.id, email: p.email, active: !!body.active });
    }
    return send(400, { message: 'unknown action' });
  }
  if (u.pathname === '/rest/v1/rpc/record_offline_payment' && req.method === 'POST') {
    const body = await readBody(req);
    const f = (fx.fee_records || []).find((r) => r.id === body?.p_fee_id);
    if (!f) return send(404, { message: 'Fee record not found' });
    if (!['CASH', 'CHEQUE'].includes(body?.p_method)) return send(400, { message: 'Invalid counter payment' });
    const amt = Number(body.p_amount) || 0;
    if (amt <= 0 || amt > 1000000000) return send(400, { message: 'Invalid counter payment' });
    if (body.p_method === 'CHEQUE') {
      const c = body.p_cheque;
      if (!c || !/^[0-9]{6}$/.test(String(c.number ?? '')) || String(c.bank ?? '').trim().length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.date ?? '')))
        return send(400, { message: 'Invalid cheque details' });
    }
    const p = f.payload;
    const due = () => (p.totalFee ?? 0) - (p.paidAmount ?? 0);
    // idempotent retry: same client_request_id returns the original receipt
    if (body.p_client_id) {
      const prior = (fx.offline_fee_receipts ?? []).find((r) => r.client_request_id === body.p_client_id);
      if (prior) return send(200, { receipt_no: prior.receipt_no, amount: prior.amount, method: prior.method, status: prior.status, fee_id: prior.fee_id, student: p.studentName, paid: p.paidAmount ?? 0, balance: due(), duplicate: true });
    }
    if (amt > due()) return send(400, { message: 'Amount exceeds balance due' });
    fx.offline_receipt_counter = (fx.offline_receipt_counter ?? 0) + 1;
    const rno = 'RCP-demo_2026-' + String(fx.offline_receipt_counter).padStart(4, '0');
    const rid = 'orc_' + Date.now().toString(36) + '_' + fx.offline_receipt_counter;
    const st = body.p_method === 'CASH' ? 'CLEARED' : 'PENDING_CLEARANCE';
    (fx.offline_fee_receipts ??= []).push({ id: rid, school_id: f.school_id, session_id: f.session_id, fee_id: f.id, receipt_no: rno, amount: amt, method: body.p_method, status: st, cheque: body.p_method === 'CHEQUE' ? body.p_cheque : null, note: body.p_note ?? '', client_request_id: body.p_client_id ?? null, received_by: 'p1', created_at: new Date().toISOString(), settled_at: st === 'CLEARED' ? new Date().toISOString() : null });
    if (st === 'CLEARED') {
      p.paidAmount = (p.paidAmount ?? 0) + amt;
      p.status = (p.totalFee ?? 0) > 0 && p.paidAmount >= p.totalFee ? 'PAID' : 'PARTIAL';
      (p.transactions ??= []).push({ transactionId: rid, receiptNo: rno, amount: amt, date: new Date().toISOString().slice(0, 10), method: 'Cash', status: 'SUCCESS', feeHead: p.feeHead ?? 'Tuition & Activity Dues', sessionId: f.session_id });
    }
    return send(200, { receipt_no: rno, amount: amt, method: body.p_method, status: st, fee_id: f.id, student: p.studentName, paid: p.paidAmount ?? 0, balance: due(), duplicate: false });
  }
  if (u.pathname === '/rest/v1/rpc/clear_offline_payment' && req.method === 'POST') {
    const body = await readBody(req);
    const r = (fx.offline_fee_receipts ?? []).find((x) => x.id === body?.p_receipt);
    if (!r) return send(404, { message: 'Receipt not found' });
    if (!['CLEARED', 'BOUNCED'].includes(body?.p_outcome)) return send(400, { message: 'Invalid settlement' });
    if (r.status !== 'PENDING_CLEARANCE') return send(400, { message: 'Receipt already settled' });
    const f = (fx.fee_records || []).find((x) => x.id === r.fee_id);
    if (body.p_outcome === 'CLEARED' && f) {
      const p = f.payload;
      if (r.amount > (p.totalFee ?? 0) - (p.paidAmount ?? 0)) return send(400, { message: 'Balance changed; settle manually' });
      p.paidAmount = (p.paidAmount ?? 0) + r.amount;
      p.status = (p.totalFee ?? 0) > 0 && p.paidAmount >= p.totalFee ? 'PAID' : 'PARTIAL';
      (p.transactions ??= []).push({ transactionId: r.id, receiptNo: r.receipt_no, amount: r.amount, date: new Date().toISOString().slice(0, 10), method: 'Cheque', status: 'SUCCESS', feeHead: p.feeHead ?? 'Tuition & Activity Dues', sessionId: f.session_id });
    }
    r.status = body.p_outcome;
    r.settled_at = new Date().toISOString();
    return send(200, { receipt_no: r.receipt_no, status: r.status });
  }
  if (u.pathname === '/rest/v1/rpc/list_fee_drafts' && req.method === 'POST') {
    const body = await readBody(req);
    return send(200, (fx.fee_structure_drafts || []).filter((r) => r.session_id === body?.p_session));
  }
  if (u.pathname === '/rest/v1/rpc/copy_fee_structure' && req.method === 'POST') {
    const body = await readBody(req);
    const target = body?.p_target_session;
    if (!target || target === 'demo_2026' || !(fx.academic_sessions || []).some((s) => s.id === target))
      return send(400, { message: 'Unknown target session' });
    let copied = 0, skipped = 0;
    for (const r of (fx.fee_records || []).filter((x) => x.session_id === 'demo_2026')) {
      if ((fx.fee_structure_drafts ??= []).some((d) => d.session_id === target && d.student_id === r.student_id)) { skipped++; continue; }
      const p = r.payload;
      const t = p.tuitionFee ?? 0, x = p.examFee ?? 0, tr = p.transportFee ?? 0, ll = p.labLibraryFee ?? 0;
      fx.fee_structure_drafts.push({ id: 'drf_' + target + '_' + r.student_id, school_id: r.school_id, session_id: target, student_id: r.student_id,
        payload: { studentId: r.student_id, studentName: p.studentName, classGrade: p.classGrade, division: p.division,
          tuitionFee: t, examFee: x, transportFee: tr, labLibraryFee: ll, discountScholarship: 0, totalFee: t + x + tr + ll, dueDate: '',
          admissionNumber: (fx.students || []).find((s) => s.session_id === r.session_id && s.id === r.student_id)?.payload?.admissionNumber ?? '',
          priorDiscountScholarship: p.discountScholarship ?? 0 },
        status: 'DRAFT', created_by: 'p1', created_at: new Date().toISOString(), published_at: null });
      copied++;
    }
    return send(200, { copied, skipped, target });
  }
  if (u.pathname === '/rest/v1/rpc/adjust_fee_draft' && req.method === 'POST') {
    const body = await readBody(req);
    const d = (fx.fee_structure_drafts || []).find((r) => r.id === body?.p_draft);
    if (!d || d.status !== 'DRAFT') return send(404, { message: 'Draft not found' });
    const allowed = ['tuitionFee', 'examFee', 'transportFee', 'labLibraryFee', 'discountScholarship', 'dueDate'];
    if (!body.p_patch || Object.keys(body.p_patch).some((k) => !allowed.includes(k))) return send(400, { message: 'Invalid draft patch' });
    const p = d.payload;
    const num = (k) => Math.max(0, Number(body.p_patch[k] ?? p[k] ?? 0) || 0);
    p.tuitionFee = num('tuitionFee'); p.examFee = num('examFee'); p.transportFee = num('transportFee');
    p.labLibraryFee = num('labLibraryFee'); p.discountScholarship = num('discountScholarship');
    p.totalFee = Math.max(0, p.tuitionFee + p.examFee + p.transportFee + p.labLibraryFee - p.discountScholarship);
    if (typeof body.p_patch.dueDate === 'string' && body.p_patch.dueDate.trim()) p.dueDate = body.p_patch.dueDate.trim();
    return send(200, null);
  }
  if (u.pathname === '/rest/v1/rpc/fee_draft_preview' && req.method === 'POST') {
    const body = await readBody(req);
    const drafts = (fx.fee_structure_drafts || []).filter((d) => d.session_id === body?.p_session && d.status === 'DRAFT');
    const adm = (d) => String(d.payload.admissionNumber ?? '').trim().toLowerCase();
    const unmapped = drafts.filter((d) => !adm(d) || !(fx.students || []).some((s) => s.session_id === d.session_id && String(s.payload?.admissionNumber ?? '').trim().toLowerCase() === adm(d))).map((d) => d.payload.studentName);
    return send(200, { total: drafts.length, eligible: drafts.length - unmapped.length, unmapped });
  }
  if (u.pathname === '/rest/v1/rpc/fee_publication_status' && req.method === 'POST') {
    const body = await readBody(req);
    const ap = openApproval(body?.p_session);
    return send(200, ap ? { approved: true, session: body.p_session, approval_id: ap.id, approved_at: ap.approved_at, expires_at: ap.expires_at, approved_by: 'Principal', note: ap.note } : { approved: false, session: body?.p_session });
  }
  if (u.pathname === '/rest/v1/rpc/approve_fee_publication' && req.method === 'POST') {
    const body = await readBody(req);
    const drafts = (fx.fee_structure_drafts || []).filter((d) => d.session_id === body?.p_session && d.status === 'DRAFT').length;
    if (!(fx.academic_sessions || []).some((s) => s.id === body?.p_session)) return send(400, { message: 'Unknown session', code: '23514' });
    if (drafts === 0) return send(400, { message: 'There are no drafts to approve', code: '23514' });
    for (const a of (fx.fee_publication_approvals ??= [])) if (a.session_id === body.p_session && !a.consumed_at && !a.revoked_at) a.revoked_at = new Date().toISOString();
    const now = Date.now();
    const ap = { id: 'apr_' + now, session_id: body.p_session, approved_at: new Date(now).toISOString(), expires_at: new Date(now + 24 * 3600e3).toISOString(), note: String(body.p_note ?? ''), consumed_at: null, revoked_at: null };
    fx.fee_publication_approvals.push(ap);
    return send(200, { approval_id: ap.id, session: ap.session_id, expires_at: ap.expires_at, drafts });
  }
  if (u.pathname === '/rest/v1/rpc/revoke_fee_publication' && req.method === 'POST') {
    const body = await readBody(req);
    const ap = openApproval(body?.p_session);
    if (ap) ap.revoked_at = new Date().toISOString();
    return send(200, { revoked: ap ? 1 : 0, session: body?.p_session });
  }
  if (u.pathname === '/rest/v1/rpc/publish_fee_structure' && req.method === 'POST') {
    const body = await readBody(req);
    const target = body?.p_session;
    const approval = openApproval(target);
    if (!approval) return send(403, { message: 'Publishing needs a current approval for this session', code: '42501' });
    approval.consumed_at = new Date().toISOString();
    let published = 0, skipped = 0; const unmapped = [];
    for (const d of (fx.fee_structure_drafts || []).filter((x) => x.session_id === target && x.status === 'DRAFT')) {
      const admKey = String(d.payload.admissionNumber ?? '').trim().toLowerCase();
      const st = admKey ? (fx.students || []).find((s) => s.session_id === target && String(s.payload?.admissionNumber ?? '').trim().toLowerCase() === admKey) : null;
      if (!st) { unmapped.push(d.payload.studentName ?? d.student_id); continue; }
      if ((fx.fee_records || []).some((f) => f.session_id === target && f.student_id === st.id)) { skipped++; continue; }
      const p = d.payload;
      const nid = 'published_' + target + '_' + d.student_id;
      fx.fee_records.push({ id: nid, school_id: d.school_id, session_id: target, section_id: st.section_id, student_id: st.id,
        payload: { id: nid, studentId: st.id, studentName: p.studentName, classGrade: st.payload?.classGrade ?? p.classGrade, division: st.payload?.division ?? p.division,
          tuitionFee: p.tuitionFee, examFee: p.examFee, transportFee: p.transportFee, labLibraryFee: p.labLibraryFee,
          discountScholarship: p.discountScholarship, totalFee: p.totalFee, paidAmount: 0, status: 'PENDING', dueDate: p.dueDate ?? '', transactions: [] } });
      d.status = 'PUBLISHED'; d.published_at = new Date().toISOString();
      published++;
    }
    return send(200, { published, skipped, unmapped, session: target, approval_id: approval.id });
  }
  if (u.pathname === '/rest/v1/rpc/save_school_policy' && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const pol = b.p_policy;
    const allowed = ['photoRequired', 'domicileMode', 'capacityMode', 'sectionCapacity', 'admissionPrefix'];
    if (!pol || typeof pol !== 'object' || Array.isArray(pol) || Object.keys(pol).some((k) => !allowed.includes(k))) return send(400, { message: 'Invalid policy', code: '23514' });
    if ('photoRequired' in pol && typeof pol.photoRequired !== 'boolean') return send(400, { message: 'photoRequired must be true or false', code: '23514' });
    if ('domicileMode' in pol && !['OFF', 'OPTIONAL', 'REQUIRED'].includes(String(pol.domicileMode).toUpperCase())) return send(400, { message: 'domicileMode must be OFF, OPTIONAL or REQUIRED', code: '23514' });
    if ('capacityMode' in pol && !['OFF', 'WARN', 'ENFORCE'].includes(String(pol.capacityMode).toUpperCase())) return send(400, { message: 'capacityMode must be OFF, WARN or ENFORCE', code: '23514' });
    if ('sectionCapacity' in pol && !(Number.isInteger(pol.sectionCapacity) && pol.sectionCapacity >= 0 && pol.sectionCapacity <= 999)) return send(400, { message: 'sectionCapacity must be a whole number from 0 to 999', code: '23514' });
    if ('admissionPrefix' in pol && !/^[A-Za-z0-9-]{1,12}$/.test(String(pol.admissionPrefix).trim())) return send(400, { message: 'admissionPrefix must be 1 to 12 letters, digits or hyphens', code: '23514' });
    const rows = (fx.school_profile ??= []);
    let row = rows.find((r) => r.school_id === 'revenex_demo');
    if (!row) rows.push((row = { school_id: 'revenex_demo', payload: {} }));
    const cur = row.payload.policy ?? {};
    const next = { ...cur, ...pol };
    if (next.domicileMode) next.domicileMode = String(next.domicileMode).toUpperCase();
    if (next.capacityMode) next.capacityMode = String(next.capacityMode).toUpperCase();
    row.payload.policy = next;
    return send(200, { photoRequired: false, domicileMode: 'OPTIONAL', capacityMode: 'WARN', sectionCapacity: 0, admissionPrefix: 'ADM', ...next });
  }
  // ---- records, faculty, renames, totals (mirrors 202612010024_records_and_faculty.sql for screens) ----
  const rec = u.pathname.match(/^\/rest\/v1\/rpc\/(save_expense|void_expense|expense_totals|fee_totals|receipt_totals|save_catalog_record|delete_catalog_record|save_faculty_profile|set_teacher_sections|set_teacher_archived|rename_class|rename_section)$/);
  if (rec && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const S = 'revenex_demo', SES = 'demo_2026';
    const bad = (m, code = '23514', status = 400) => send(status, { message: m, code });
    const nowIso = () => new Date().toISOString();
    const revise = (table, id, action, before, after, reason) => (fx.record_revisions ??= []).push({
      id: fx.record_revisions.length + 1, school_id: S, session_id: SES, table_name: table, record_id: id, action, before, after, reason: reason ?? '', actor_id: 'p1', created_at: nowIso() });
    const need = (r, what) => (String(r ?? '').trim().length < 3 ? `A reason of at least 3 characters is required to ${what}` : null);
    const name = rec[1];
    if (name === 'fee_totals') {
      const rows = (fx.fee_records || []).filter((r) => r.session_id === SES);
      return send(200, { billed: rows.reduce((t, r) => t + (r.payload.totalFee ?? 0), 0), collected: rows.reduce((t, r) => t + (r.payload.paidAmount ?? 0), 0), records: rows.length });
    }
    if (name === 'receipt_totals') {
      const rows = fx.fee_payment_receipts || [];
      return send(200, { amount: rows.reduce((t, r) => t + (r.amount ?? 0), 0), count: rows.length });
    }
    if (name === 'expense_totals') {
      const rows = (fx.expenses || []).filter((e) => (e.payload.status ?? 'ACTIVE') !== 'VOID');
      const month = istTodayIso().slice(0, 7);
      return send(200, { month: rows.filter((e) => String(e.payload.date).startsWith(month)).reduce((t, e) => t + e.payload.amountPaise, 0),
        session: rows.reduce((t, e) => t + e.payload.amountPaise, 0), count: rows.length, voided: (fx.expenses || []).length - rows.length });
    }
    if (name === 'save_expense') {
      const p = b.p_payload ?? {};
      if (!(Number.isInteger(p.amountPaise) && p.amountPaise > 0)) return bad('amountPaise must be a whole number above zero');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date ?? '') || p.date > istTodayIso()) return bad('Date must be a real date that is not in the future');
      if (!['SUPPLIES', 'REPAIRS', 'UTILITIES', 'SALARY', 'TRANSPORT', 'EVENTS', 'OTHER'].includes(p.category)) return bad('Unknown expense category');
      if (String(p.paidTo ?? '').trim().length < 2) return bad('paidTo is too short');
      const clean = { date: p.date, category: p.category, paidTo: String(p.paidTo).trim(), amountPaise: p.amountPaise, note: String(p.note ?? '').trim() };
      const rows = (fx.expenses ??= []);
      if (!b.p_id) {
        const id = 'exp_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
        const row = { id, school_id: S, session_id: SES, payload: { ...clean, id, status: 'ACTIVE', recordedBy: 'Demo Admin', recordedAt: nowIso() } };
        rows.push(row); revise('expenses', id, 'CREATE', null, row.payload, b.p_reason);
        return send(200, row);
      }
      const row = rows.find((r) => r.id === b.p_id);
      if (!row) return bad('Expense not found', 'P0002', 404);
      const m = need(b.p_reason, 'change an expense'); if (m) return bad(m);
      if (row.payload.status === 'VOID') return bad('A voided expense cannot be edited');
      const before = { ...row.payload };
      row.payload = { ...row.payload, ...clean, lastEditedBy: 'Demo Admin', lastEditedAt: nowIso() };
      revise('expenses', row.id, 'UPDATE', before, row.payload, b.p_reason);
      return send(200, row);
    }
    if (name === 'void_expense') {
      const row = (fx.expenses || []).find((r) => r.id === b.p_id);
      if (!row) return bad('Expense not found', 'P0002', 404);
      const m = need(b.p_reason, 'void an expense'); if (m) return bad(m);
      if (row.payload.status === 'VOID') return bad('This expense is already void');
      const before = { ...row.payload };
      row.payload = { ...row.payload, status: 'VOID', voidReason: String(b.p_reason).trim(), voidedBy: 'Demo Admin', voidedAt: nowIso() };
      revise('expenses', row.id, 'VOID', before, row.payload, b.p_reason);
      return send(200, row);
    }
    if (name === 'save_catalog_record' || name === 'delete_catalog_record') {
      const table = b.p_table;
      if (!['events', 'library_books', 'inventory', 'transport_routes'].includes(table)) return bad('Unknown record type');
      const rows = (fx[table] ??= []);
      if (name === 'delete_catalog_record') {
        const m = need(b.p_reason, 'remove a record'); if (m) return bad(m);
        const i = rows.findIndex((r) => r.id === b.p_id);
        if (i < 0) return bad('Record not found', 'P0002', 404);
        const pl = rows[i].payload;
        if (table === 'library_books' && (pl.availableCopies ?? 0) < (pl.totalCopies ?? 0)) return bad('Some copies are still issued. Return them before removing the book');
        if (table === 'transport_routes' && (pl.assignedStudents ?? 0) > 0) return bad('Students are assigned to this route. Reassign them before removing it');
        const [gone] = rows.splice(i, 1);
        revise(table, gone.id, 'DELETE', gone.payload, null, b.p_reason);
        return send(200, null);
      }
      const p = b.p_payload ?? {};
      const label = { events: 'title', library_books: 'title', inventory: 'itemName', transport_routes: 'routeName' }[table];
      if (!String(p[label] ?? '').trim()) return bad(label + ' is required');
      if (table === 'library_books' && !(p.totalCopies >= 1 && p.availableCopies >= 0 && p.availableCopies <= p.totalCopies)) return bad('Available copies cannot exceed total copies');
      if (table === 'transport_routes' && !(p.totalCapacity >= 1 && (p.assignedStudents ?? 0) <= p.totalCapacity)) return bad('Assigned students cannot exceed the vehicle capacity');
      if (table === 'events' && !/^\d{2} \w{3} \d{4}$/.test(p.date ?? '')) return bad('Date must look like 05 Nov 2026');
      if (!b.p_id) {
        const id = { events: 'evt_', library_books: 'book_', inventory: 'inv_', transport_routes: 'route_' }[table] + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
        const payload = { ...p, id, schoolId: S, ...(table === 'library_books' ? { issuedCount: 0 } : {}) };
        rows.push({ id, school_id: S, session_id: SES, owner_id: 'p1', payload });
        revise(table, id, 'CREATE', null, payload, b.p_reason);
        return send(200, { id, payload });
      }
      const row = rows.find((r) => r.id === b.p_id);
      if (!row) return bad('Record not found', 'P0002', 404);
      const before = row.payload;
      row.payload = { ...p, id: row.id, schoolId: S, ...(table === 'library_books' ? { issuedCount: before.issuedCount ?? 0 } : {}) };
      revise(table, row.id, 'UPDATE', before, row.payload, b.p_reason);
      return send(200, { id: row.id, payload: row.payload });
    }
    if (name === 'save_faculty_profile' || name === 'set_teacher_sections' || name === 'set_teacher_archived') {
      const t = (fx.teachers || []).find((r) => r.id === b.p_id);
      if (!t) return bad('Faculty record not found', 'P0002', 404);
      const labels = (profileId) => (fx.section_teachers || []).filter((x) => x.profile_id === profileId).map((x) => {
        const sec = (fx.sections || []).find((y) => y.id === x.section_id); const cls = (fx.classes || []).find((c) => c.id === sec?.class_id);
        return `${cls?.grade ?? ''}-${sec?.division ?? ''}`;
      });
      const before = { ...t.payload };
      if (name === 'save_faculty_profile') {
        const patch = b.p_patch ?? {};
        const allowed = ['employeeId', 'name', 'dob', 'gender', 'department', 'designation', 'qualification', 'phone', 'subjects', 'experienceYears', 'joiningDate', 'weeklyPeriods'];
        if (Object.keys(patch).some((k) => !allowed.includes(k))) return bad('Unknown field in faculty');
        if ('name' in patch && String(patch.name).trim().length < 3) return bad('Name must be at least 3 characters');
        t.payload = { ...t.payload, ...patch };
        if (patch.name) { const pr = (fx.profiles || []).find((x) => x.id === t.profile_id); if (pr) pr.name = patch.name; }
        revise('teachers', t.id, 'UPDATE', before, t.payload, b.p_reason);
        return send(200, t);
      }
      if (name === 'set_teacher_sections') {
        if (t.payload.status === 'ARCHIVED') return bad('Restore this faculty member before assigning sections');
        const ids = [...new Set(b.p_sections ?? [])];
        if (ids.length > 12) return bad('At most 12 sections per teacher');
        if (ids.some((id) => !(fx.sections || []).some((x) => x.id === id))) return bad('Section is not in this school and session');
        fx.section_teachers = (fx.section_teachers || []).filter((x) => x.profile_id !== t.profile_id);
        for (const id of ids) fx.section_teachers.push({ id: 'st_' + t.id + '_' + id, school_id: S, session_id: SES, section_id: id, profile_id: t.profile_id });
        t.payload = { ...t.payload, assignedClasses: labels(t.profile_id) };
        revise('teachers', t.id, 'ASSIGN', { assignedClasses: before.assignedClasses }, { assignedClasses: t.payload.assignedClasses }, b.p_reason);
        return send(200, t);
      }
      const m = need(b.p_reason, b.p_archived ? 'archive a faculty member' : 'restore a faculty member'); if (m) return bad(m);
      if (t.profile_id === 'p1') return bad('You cannot archive your own record');
      if (b.p_archived) {
        if (t.payload.status === 'ARCHIVED') return bad('Already archived');
        const kept = (fx.section_teachers || []).filter((x) => x.profile_id === t.profile_id).map((x) => x.section_id);
        fx.section_teachers = (fx.section_teachers || []).filter((x) => x.profile_id !== t.profile_id);
        t.payload = { ...t.payload, status: 'ARCHIVED', archivedSections: kept, assignedClasses: [] };
        revise('teachers', t.id, 'ARCHIVE', before, t.payload, b.p_reason);
      } else {
        if (t.payload.status !== 'ARCHIVED') return bad('This faculty member is not archived');
        for (const id of t.payload.archivedSections ?? []) (fx.section_teachers ??= []).push({ id: 'st_' + t.id + '_' + id, school_id: S, session_id: SES, section_id: id, profile_id: t.profile_id });
        const { archivedSections, ...rest } = t.payload; void archivedSections;
        t.payload = { ...rest, status: 'ACTIVE', assignedClasses: labels(t.profile_id) };
        revise('teachers', t.id, 'RESTORE', before, t.payload, b.p_reason);
      }
      return send(200, t);
    }
    if (name === 'rename_class' || name === 'rename_section') {
      const isClass = name === 'rename_class';
      const target = isClass ? (fx.classes || []).find((c) => c.id === b.p_class) : (fx.sections || []).find((x) => x.id === b.p_section);
      if (!target) return bad(isClass ? 'Class not found' : 'Section not found', 'P0002', 404);
      const value = String(isClass ? b.p_grade : b.p_division ?? '').trim();
      if (isClass ? !/^[A-Za-z0-9][A-Za-z0-9 ./+-]{0,19}$/.test(value) : !/^[A-Za-z0-9]{1,3}$/.test(value)) return bad(isClass ? 'Grade must be 1 to 20 letters, digits, spaces or . / + -' : 'Division must be 1 to 3 letters or digits');
      const next = isClass ? value : value.toUpperCase();
      const cur = isClass ? target.grade : target.division;
      if (cur === next) return bad('The name is unchanged');
      if (isClass && (fx.classes || []).some((c) => c.id !== target.id && c.grade.toLowerCase() === next.toLowerCase())) return bad('Another class already has that name');
      if (!isClass && (fx.sections || []).some((x) => x.id !== target.id && x.class_id === target.class_id && x.division.toUpperCase() === next)) return bad('This class already has that section');
      const secIds = isClass ? (fx.sections || []).filter((x) => x.class_id === target.id).map((x) => x.id) : [target.id];
      const cls = isClass ? target : (fx.classes || []).find((c) => c.id === target.class_id);
      const oldGrade = cls?.grade;
      const counts = {};
      for (const tbl of ['students', 'fee_records', 'timetables', 'assignments', 'exams', 'study_materials']) {
        let n = 0;
        for (const r of fx[tbl] || []) if (secIds.includes(r.section_id)) {
          if (isClass && 'classGrade' in r.payload) { r.payload.classGrade = next; n++; }
          if (!isClass && 'division' in r.payload) { r.payload.division = next; n++; }
        }
        counts[tbl] = n;
      }
      let changed = 0;
      for (const t of fx.teachers || []) {
        const old = t.payload.assignedClasses;
        if (!Array.isArray(old)) continue;
        const updated = old.map((l) => {
          for (const sid of secIds) { const sec = (fx.sections || []).find((x) => x.id === sid); const was = isClass ? `${oldGrade}-${sec.division}` : `${oldGrade}-${cur}`;
            if (l === was) return isClass ? `${next}-${sec.division}` : `${oldGrade}-${next}`; }
          return l;
        });
        if (JSON.stringify(updated) !== JSON.stringify(old)) { t.payload.assignedClasses = updated; changed++; }
      }
      counts.teachers = changed;
      if (isClass) target.grade = next; else target.division = next;
      revise(isClass ? 'classes' : 'sections', target.id, 'RENAME', isClass ? { grade: cur } : { division: cur }, { [isClass ? 'grade' : 'division']: next, updated: counts }, b.p_reason);
      return send(200, { [isClass ? 'class' : 'section']: target.id, [isClass ? 'grade' : 'division']: next, updated: counts });
    }
  }
  // ---- parent links ----
  if (u.pathname === '/rest/v1/rpc/link_parent_student' && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const parent = (fx.profiles || []).find((p) => p.id === b.p_parent);
    if (!parent || parent.role !== 'PARENT') return send(400, { message: 'Choose an account with the Parent role in this school', code: '23514' });
    if (parent.deactivated_at) return send(400, { message: 'That parent account is deactivated', code: '23514' });
    if (!(fx.students || []).some((s) => s.id === b.p_student)) return send(400, { message: 'Student not found in this school and session', code: '23514' });
    const links = (fx.parent_student_links ??= []);
    const existing = links.find((l) => l.parent_id === b.p_parent && l.student_id === b.p_student);
    if (existing) return send(200, { id: existing.id, created: false });
    if (links.filter((l) => l.student_id === b.p_student).length >= 6) return send(400, { message: 'This student already has 6 linked parent accounts', code: '23514' });
    if (links.filter((l) => l.parent_id === b.p_parent).length >= 12) return send(400, { message: 'This parent account already has 12 linked students', code: '23514' });
    const id = 'link_' + String(b.p_parent).replace(/-/g, '').slice(0, 12) + '_' + b.p_student;
    links.push({ id, school_id: parent.school_id, session_id: parent.session_id, parent_id: b.p_parent, student_id: b.p_student });
    return send(200, { id, created: true });
  }
  if (u.pathname === '/rest/v1/rpc/unlink_parent_student' && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const links = (fx.parent_student_links ??= []);
    const i = links.findIndex((l) => l.id === b.p_link);
    if (i < 0) return send(404, { message: 'Link not found', code: 'P0002' });
    links.splice(i, 1);
    return send(200, null);
  }
  // ---- admissions (mirrors 202612010021_admissions.sql closely enough for screens) ----
  if (u.pathname.startsWith('/storage/v1/object/') && req.method === 'POST') {
    if (u.pathname.startsWith('/storage/v1/object/sign/')) return send(200, { signedURL: u.pathname.replace('/storage/v1', '') + '?token=mock' });
    return send(200, { Key: u.pathname.replace('/storage/v1/object/', '') });
  }
  const adm = u.pathname.match(/^\/rest\/v1\/rpc\/(create_admission_application|update_admission_application|submit_admission_application|review_admission_application|allocate_admission_section|finalize_admission|delete_admission_draft|attach_admission_document|detach_admission_document|find_admission_duplicates)$/);
  if (adm && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const S = 'revenex_demo', SES = 'demo_2026';
    const apps = (fx.admission_applications ??= []);
    const events = (fx.admission_status_events ??= []);
    const docs = (fx.admission_documents ??= []);
    const now = () => new Date().toISOString();
    const bad = (m, code = '23514') => send(400, { message: m, code });
    const event = (a, from, to, remark) => events.push({ id: events.length + 1, school_id: S, session_id: SES, application_id: a.id, from_status: from, to_status: to, actor_id: 'p1', remark: remark ?? '', created_at: now() });
    const find = () => apps.find((a) => a.id === (b.p_id ?? b.p_application));
    const checkApplicant = (p) => {
      const n = String(p?.applicant?.name ?? '').trim();
      if (p && 'applicant' in p && n.length < 3) return 'Applicant name must be at least 3 characters';
      const d = p?.applicant?.dob;
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'Date of birth must be YYYY-MM-DD';
      return null;
    };
    const name = adm[1];
    if (name === 'create_admission_application') {
      const p = b.p_payload;
      if (!p?.applicant) return bad('Applicant details are required');
      const m = checkApplicant(p); if (m) return bad(m);
      const a = { id: crypto.randomUUID(), school_id: S, session_id: SES, status: 'DRAFT', requested_class_id: p.requested_class_id ?? null,
        allocated_section_id: null, student_id: null, applicant: p.applicant, guardians: p.guardians ?? [], previous_school: p.previous_school ?? {},
        domicile: p.domicile ?? {}, remarks: p.remarks ?? '', verification_remark: '', admission_number: null, version: 1, created_by: 'p1',
        reviewed_by: null, created_at: now(), updated_at: now(), submitted_at: null, reviewed_at: null };
      apps.push(a); event(a, null, 'DRAFT', 'Application created');
      return send(200, a);
    }
    if (name === 'find_admission_duplicates') {
      const nm = String(b.p_name ?? '').trim().toLowerCase();
      if (nm.length < 3) return send(200, []);
      const out = [];
      for (const a of apps) if (a.status !== 'REJECTED' && String(a.applicant?.name).trim().toLowerCase() === nm && b.p_dob && a.applicant?.dob === b.p_dob) out.push({ kind: 'application', id: a.id, name: a.applicant.name, status: a.status });
      for (const s of fx.students || []) if (String(s.payload?.name).trim().toLowerCase() === nm && b.p_dob && s.payload?.dob === b.p_dob) out.push({ kind: 'student', id: s.id, name: s.payload.name, status: s.payload.status ?? 'ACTIVE' });
      return send(200, out);
    }
    const a = find();
    if (!a) return send(404, { message: 'Application not found', code: 'P0002' });
    if (name === 'attach_admission_document') {
      if (['REJECTED', 'ENROLLED'].includes(a.status)) return bad('Documents cannot be changed on a closed application');
      const d = { id: crypto.randomUUID(), school_id: S, session_id: SES, application_id: a.id, file_id: b.p_file, category: b.p_category, created_at: now() };
      docs.push(d); return send(200, d);
    }
    if (name === 'detach_admission_document') return send(404, { message: 'Document not found', code: 'P0002' });
    if (b.p_expected_version !== undefined && b.p_expected_version !== a.version) return send(409, { message: 'This application was changed by someone else. Reload and try again.', code: '40001' });
    const touch = () => { a.version += 1; a.updated_at = now(); };
    if (name === 'update_admission_application') {
      if (!['DRAFT', 'SUBMITTED'].includes(a.status)) return bad('Only draft or submitted applications can be edited');
      const m = checkApplicant(b.p_payload); if (m) return bad(m);
      for (const k of ['applicant', 'guardians', 'previous_school', 'domicile', 'remarks', 'requested_class_id']) if (k in b.p_payload) a[k] = b.p_payload[k];
      touch(); if (a.status !== 'DRAFT') event(a, a.status, a.status, 'Application edited');
      return send(200, a);
    }
    if (name === 'submit_admission_application') {
      if (a.status !== 'DRAFT') return bad('Only a draft can be submitted');
      const missing = [];
      if (!a.applicant?.dob) missing.push('date of birth');
      if (!a.requested_class_id) missing.push('requested class');
      if (!(a.guardians || []).some((g) => g.name && g.phone)) missing.push('a guardian with a phone number');
      if (missing.length) return bad('Cannot submit. Missing: ' + missing.join(', '));
      a.status = 'SUBMITTED'; a.submitted_at = now(); touch(); event(a, 'DRAFT', 'SUBMITTED', 'Application submitted');
      return send(200, a);
    }
    if (name === 'delete_admission_draft') {
      if (a.status !== 'DRAFT') return bad('Only a draft can be deleted');
      apps.splice(apps.indexOf(a), 1); return send(200, null);
    }
    const alloc = (sectionId) => {
      const sec = (fx.sections || []).find((s) => s.id === sectionId);
      if (!sec) return { error: 'Section is not in this school and session' };
      if (a.requested_class_id && sec.class_id !== a.requested_class_id) return { error: 'Section belongs to a different class than the one requested' };
      a.allocated_section_id = sec.id;
      return { value: { section_id: sec.id, occupancy: (fx.students || []).filter((s) => s.section_id === sec.id).length, capacity: 0, capacityMode: 'WARN', overCapacity: false } };
    };
    if (name === 'review_admission_application') {
      const to = b.p_status; const from = a.status;
      const ok = (from === 'SUBMITTED' && ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'WAITLISTED'].includes(to))
        || (from === 'UNDER_REVIEW' && ['APPROVED', 'REJECTED', 'WAITLISTED'].includes(to))
        || (from === 'WAITLISTED' && ['UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(to))
        || (from === 'APPROVED' && ['UNDER_REVIEW', 'REJECTED'].includes(to));
      if (!ok) return bad(`An application that is ${from} cannot move to ${to}`);
      if (to === 'REJECTED' && String(b.p_remark ?? '').trim().length < 3) return bad('A reason is required to reject an application');
      a.status = to; a.verification_remark = String(b.p_remark ?? '').trim(); a.reviewed_by = 'p1'; a.reviewed_at = now();
      if (to !== 'APPROVED') a.allocated_section_id = null;
      let allocation = null;
      if (to === 'APPROVED' && b.p_section_id) { const r = alloc(b.p_section_id); if (r.error) { a.status = from; return bad(r.error); } allocation = r.value; }
      touch(); event(a, from, to, a.verification_remark);
      return send(200, { ...a, allocation });
    }
    if (name === 'allocate_admission_section') {
      if (a.status !== 'APPROVED') return bad('Only an approved application can be given a section');
      const r = alloc(b.p_section_id); if (r.error) return bad(r.error);
      touch(); event(a, 'APPROVED', 'APPROVED', 'Section allocated: ' + b.p_section_id);
      return send(200, { ...a, allocation: r.value });
    }
    if (name === 'finalize_admission') {
      if (a.status !== 'APPROVED') return bad('Only an approved application can be enrolled');
      if (!a.allocated_section_id) return bad('Allocate a section before enrolling');
      const sec = (fx.sections || []).find((s) => s.id === a.allocated_section_id);
      const cls = (fx.classes || []).find((c) => c.id === sec?.class_id);
      const used = new Set((fx.students || []).map((s) => String(s.payload?.admissionNumber).toLowerCase()));
      let n = (fx.admission_counters ??= [{ last_no: 0 }])[0].last_no, num;
      do { n += 1; num = 'ADM-' + String(n).padStart(5, '0'); } while (used.has(num.toLowerCase()));
      fx.admission_counters[0].last_no = n;
      const sid = 'stu_' + a.id.replace(/-/g, '');
      const g = a.guardians?.[0] ?? {};
      const roll = Math.max(0, ...(fx.students || []).filter((s) => s.section_id === sec.id).map((s) => Number(s.payload?.rollNumber) || 0)) + 1;
      (fx.students ??= []).push({ id: sid, school_id: S, session_id: SES, section_id: sec.id, profile_id: null, payload: {
        id: sid, name: a.applicant.name, admissionNumber: num, rollNumber: roll, dob: a.applicant.dob ?? '', gender: a.applicant.gender || 'Unspecified',
        bloodGroup: a.applicant.bloodGroup || 'Unknown', parentName: g.name ?? '', parentPhone: g.phone ?? '', parentEmail: g.email ?? '',
        address: a.applicant.address ?? '', admissionDate: istTodayIso(), classGrade: cls?.grade ?? '', division: sec.division,
        schoolId: S, sessionId: SES, status: 'ACTIVE', attendancePercent: 0 } });
      if ((b.p_fee_amount ?? 0) > 0) (fx.fee_records ??= []).push({ id: 'enrollment_' + sid, school_id: S, session_id: SES, section_id: sec.id, student_id: sid,
        payload: { studentId: sid, studentName: a.applicant.name, classGrade: cls?.grade ?? '', division: sec.division, tuitionFee: b.p_fee_amount, examFee: 0, transportFee: 0,
          labLibraryFee: 0, discountScholarship: 0, totalFee: b.p_fee_amount, paidAmount: 0, status: 'PENDING', dueDate: istTodayIso(), transactions: [] } });
      a.status = 'ENROLLED'; a.student_id = sid; a.admission_number = num; touch(); event(a, 'APPROVED', 'ENROLLED', 'Enrolled as ' + num);
      return send(200, a);
    }
  }
  if (u.pathname.startsWith('/rest/v1/rpc/')) return send(200, null);
  send(404, { message: 'not mocked: ' + u.pathname });
});
server.listen(9999, () => console.log('mock supabase on :9999'));
