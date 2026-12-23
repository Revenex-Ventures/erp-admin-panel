// Throwaway mock Supabase (auth + PostgREST) for local UI development of the admin panel.
// In memory, no RLS/keys/grants: it is for screens only, never proof of backend behavior.
// Backend guarantees are verified by validation/ (disposable PostgreSQL) instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Mock data persists across restarts in MOCK_STATE (default mock/.state.json, git-ignored).
// `npm run mock -- --fresh` (or deleting the file) starts again from fixtures.json.
const STATE = process.env.MOCK_STATE ?? path.join(here, '.state.json');
const fresh = process.argv.includes('--fresh') || !fs.existsSync(STATE);
const fx = JSON.parse(fs.readFileSync(fresh ? path.join(here, 'fixtures.json') : STATE, 'utf8'));
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(STATE, JSON.stringify(fx), (e) => e && console.error('mock state save failed:', e.message)), 150);
}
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


// ---- Auth (multi-user, TOTP MFA, Google OAuth stand-in) ----------------------------
// Tokens are unsigned JWT-shaped strings so supabase-js can read `aal` like it does in
// production. This is a dev stand-in, not a security boundary.
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const mkToken = (uid, aal, amr) => `${b64u({ alg: 'none', typ: 'JWT' })}.${b64u({ sub: uid, aal, amr: amr.map((m) => ({ method: m, timestamp: Math.floor(Date.now() / 1000) })), role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.mock`;
const readToken = (req) => {
  const raw = String(req.headers.authorization ?? '').replace(/^Bearer /i, '');
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString()); } catch { return null; }
};
const authUsers = new Map(); // uid -> { id, email, factors: [{ id, secret, status, friendly_name }] }
function authUserFor(email) {
  const p = (fx.profiles || []).find((x) => String(x.email).toLowerCase() === String(email).toLowerCase());
  const id = p?.id ?? `ext_${Buffer.from(String(email)).toString('hex').slice(0, 12)}`; // unknown account: no profile row
  if (!authUsers.has(id)) authUsers.set(id, { id, email: p?.email ?? email, factors: [] });
  return authUsers.get(id);
}
const userJson = (u) => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated',
  factors: u.factors.map((f) => ({ id: f.id, factor_type: 'totp', friendly_name: f.friendly_name, status: f.status, created_at: f.created_at, updated_at: f.created_at })) });
const sessionJson = (u, aal, amr) => ({ access_token: mkToken(u.id, aal, amr), token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `mock-refresh.${u.id}.${aal}`, user: userJson(u) });
// RFC 6238 TOTP (SHA-1, 30 s, 6 digits) so codes from a real authenticator app work.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(s) { let bits = ''; for (const c of s.replace(/=+$/, '')) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const challenges = new Map(); // challengeId -> factorId
const storageObjects = new Map(); // "<bucket>/<path>" -> { body, type }
// The signed-in user behind a REST/RPC request (from the mock JWT). Falls back to the demo
// principal for requests without a token (e.g. scripts hitting the mock directly).
function callerId(req) {
  const tok = readToken(req);
  return tok?.sub ?? 'p2';
}

// Mirrors the Android inbox triggers (erp_private.notice_inbox_event / leave decision insert).
function noticeRecipients(audience, sectionId) {
  return (fx.profiles || []).filter((p) => !p.deactivated_at && (
    ['PRINCIPAL', 'ADMIN'].includes(p.role) || audience === 'All School'
    || (audience === 'Teachers' && ['TEACHER', 'CLASS_TEACHER'].includes(p.role))
    || (audience === 'Students' && p.role === 'STUDENT') || (audience === 'Guardians' && p.role === 'PARENT')
    || (audience === 'Class' && (
      (fx.section_teachers || []).some((t) => t.profile_id === p.id && t.section_id === sectionId)
      || (fx.students || []).some((s) => s.section_id === sectionId && (s.profile_id === p.id
        || (fx.parent_student_links || []).some((l) => l.student_id === s.id && l.parent_id === p.id)))))));
}
function notify(recipientId, title, message, category, actionableId, eventKey) {
  const list = (fx.notifications ??= []);
  if (eventKey && list.some((n) => n.recipient_id === recipientId && n.event_key === eventKey)) return;
  list.push({ id: crypto.randomUUID(), school_id: 'revenex_demo', session_id: 'demo_2026', recipient_id: recipientId, title, message,
    category, is_read: false, actionable_id: actionableId ?? null, event_key: eventKey ?? null, created_at: new Date().toISOString() });
}
function audit(actorId, action, table, recordId) {
  (fx.audit_logs ??= []).push({ id: 'log_' + crypto.randomUUID(), school_id: 'revenex_demo', session_id: 'demo_2026', actor_id: actorId,
    action, table_name: table, record_id: recordId, created_at: new Date().toISOString() });
}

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
  if (req.method !== 'GET') res.on('finish', scheduleSave);
  if (req.method !== 'GET' && rtClients.size && !u.pathname.startsWith('/auth/')) {
    const before = new Map(Object.keys(fx).map((k) => [k, JSON.stringify(fx[k])]));
    res.on('finish', () => {
      for (const k of Object.keys(fx)) if (before.get(k) !== JSON.stringify(fx[k])) broadcastChange(k, 'UPDATE', null);
    });
  }

  // ---- auth ----
  if (u.pathname.startsWith('/auth/v1/')) {
    const authErr = (code, error_code, msg) => send(code, { code, error_code, msg, message: msg });
    const tok = readToken(req);
    const me = tok ? [...authUsers.values()].find((x) => x.id === tok.sub) : null;
    if (u.pathname === '/auth/v1/token' && req.method === 'POST') {
      const body = (await readBody(req)) ?? {};
      const grant = u.searchParams.get('grant_type');
      if (grant === 'password') {
        if (!body.email || !body.password) return authErr(400, 'validation_failed', 'Email and password are required');
        if (String(body.password).length < 6) return authErr(400, 'invalid_credentials', 'Invalid login credentials');
        return send(200, sessionJson(authUserFor(body.email), 'aal1', ['password']));
      }
      if (grant === 'refresh_token') {
        const [, uid, aal] = String(body.refresh_token ?? '').split('.');
        const usr = authUsers.get(uid);
        if (!usr) return authErr(400, 'refresh_token_not_found', 'Invalid Refresh Token');
        return send(200, sessionJson(usr, aal === 'aal2' ? 'aal2' : 'aal1', aal === 'aal2' ? ['oauth', 'totp'] : ['password']));
      }
      if (grant === 'pkce') {
        const usr = authUsers.get(String(body.auth_code ?? '').replace(/^code_/, ''));
        if (!usr) return authErr(400, 'flow_state_not_found', 'Invalid auth code');
        return send(200, sessionJson(usr, 'aal1', ['oauth']));
      }
      return authErr(400, 'unsupported_grant_type', 'Unsupported grant type');
    }
    if (u.pathname === '/auth/v1/user' && req.method === 'GET') return me ? send(200, userJson(me)) : authErr(401, 'bad_jwt', 'Invalid token');
    if (u.pathname === '/auth/v1/logout') return send(204, null);
    // Google stand-in: a local account picker instead of accounts.google.com.
    if (u.pathname === '/auth/v1/authorize' && req.method === 'GET') {
      const redirect = u.searchParams.get('redirect_to') ?? 'http://localhost:5173/auth/callback';
      const pkce = u.searchParams.has('code_challenge') ? '1' : '';
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<!doctype html><title>Mock Google sign-in</title><body style="font-family:sans-serif;max-width:420px;margin:60px auto">
<h2>Mock Google sign-in</h2><p>Local stand-in for Google OAuth. Pick the Google account to sign in with.</p>
<form action="/auth/v1/authorize/mock-callback"><input type="hidden" name="redirect_to" value="${redirect.replace(/"/g, '&quot;')}"><input type="hidden" name="pkce" value="${pkce}">
<label>Google email <input name="email" type="email" value="principal@revenex.demo" required style="width:100%"></label>
<p><button type="submit">Continue</button></p></form></body>`);
    }
    if (u.pathname === '/auth/v1/authorize/mock-callback' && req.method === 'GET') {
      const usr = authUserFor(u.searchParams.get('email') ?? '');
      const target = new URL(u.searchParams.get('redirect_to') ?? 'http://localhost:5173/auth/callback');
      if (u.searchParams.get('pkce')) target.searchParams.set('code', `code_${usr.id}`);
      else {
        const s = sessionJson(usr, 'aal1', ['oauth']);
        target.hash = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: '3600', expires_at: String(s.expires_at), token_type: 'bearer', provider_token: 'mock-google' }).toString();
      }
      res.writeHead(302, { location: target.toString() });
      return res.end();
    }
    if (!me) return authErr(401, 'bad_jwt', 'Invalid token');
    if (u.pathname === '/auth/v1/factors' && req.method === 'POST') {
      const body = (await readBody(req)) ?? {};
      if (body.factor_type !== 'totp') return authErr(422, 'mfa_factor_type_not_supported', 'Only TOTP is supported here');
      const secret = Array.from(crypto.randomBytes(20), (b) => B32[b & 31]).join('');
      const f = { id: `factor_${crypto.randomUUID()}`, secret, status: 'unverified', friendly_name: body.friendly_name ?? 'Authenticator', created_at: new Date().toISOString() };
      me.factors.push(f);
      const uri = `otpauth://totp/Revenex:${encodeURIComponent(me.email)}?secret=${secret}&issuer=Revenex`;
      const qr = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="#f3f4f6"/><text x="80" y="76" font-size="12" text-anchor="middle">Mock QR</text><text x="80" y="94" font-size="10" text-anchor="middle">use the key below</text></svg>`;
      return send(200, { id: f.id, type: 'totp', friendly_name: f.friendly_name, totp: { qr_code: qr, secret, uri } });
    }
    const fm = u.pathname.match(/^\/auth\/v1\/factors\/([^/]+)(\/challenge|\/verify)?$/);
    const factor = fm ? me.factors.find((f) => f.id === fm[1]) : null;
    if (fm && !factor) return authErr(404, 'mfa_factor_not_found', 'Factor not found');
    if (fm && !fm[2] && req.method === 'DELETE') { me.factors = me.factors.filter((f) => f !== factor); return send(200, { id: factor.id }); }
    if (fm?.[2] === '/challenge' && req.method === 'POST') {
      const id = crypto.randomUUID(); challenges.set(id, factor.id);
      return send(200, { id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    }
    if (fm?.[2] === '/verify' && req.method === 'POST') {
      const body = (await readBody(req)) ?? {};
      if (challenges.get(body.challenge_id) !== factor.id) return authErr(422, 'mfa_challenge_expired', 'Challenge expired; try again');
      challenges.delete(body.challenge_id);
      const step = Math.floor(Date.now() / 30000);
      if (![step - 1, step, step + 1].some((s) => totp(factor.secret, s) === String(body.code ?? ''))) return authErr(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      factor.status = 'verified';
      const s = sessionJson(me, 'aal2', [...(tok.amr ?? []).map((a) => a.method), 'totp']);
      return send(200, s);
    }
    return authErr(404, 'not_found', 'Not found');
  }
  // Test-only helper: current TOTP code for a demo account's newest factor (mock only).
  if (u.pathname === '/__mock/totp') {
    const usr = authUserFor(u.searchParams.get('email') ?? '');
    const f = usr.factors.at(-1);
    return f ? send(200, { code: totp(f.secret), secret: f.secret }) : send(404, { message: 'no factor' });
  }

  const m = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
  if (m) {
    const table = m[1];
    const all = (fx[table] ??= []);
    // notifications RLS: recipient_id = auth.uid() for read and for the is_read update.
    // school_onboarding_requests RLS: only the requester can read their own row.
    const own = readToken(req) && table === 'notifications' ? (r) => r.recipient_id === callerId(req)
      : readToken(req) && table === 'school_onboarding_requests' ? (r) => r.requester_id === callerId(req)
      : null;
    const rows = own ? all.filter(own) : all;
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
        const i = all.findIndex((r) => keyOf(r) === keyOf(item));
        if (i >= 0) all[i] = { ...all[i], ...item };
        else all.push(item);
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
      fx[table] = all.filter((r) => !keep.has(r));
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
    const actor = callerId(req);
    if (!actor) return send(401, { message: 'School sign-in required', code: '42501' });
    leave.payload.status = body.p_status;
    leave.payload.approverRemark = String(body.p_remark ?? '').trim();
    audit(actor, 'LEAVE_' + body.p_status, 'leave_requests', leave.id);
    const remark = leave.payload.approverRemark;
    notify(leave.owner_id, 'Leave ' + body.p_status.toLowerCase(),
      `${leave.payload.leaveType ?? 'Leave'} request ${body.p_status.toLowerCase()}${remark ? ': ' + remark : ''}`, 'SYSTEM', leave.id, null);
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
    const actor = (fx.profiles || []).find((p) => p.id === callerId(req));
    if (!actor || !['PRINCIPAL', 'ADMIN'].includes(actor.role)) return send(403, { message: 'Notice publication access denied', code: '42501' });
    if (!body?.p_id || typeof body.p_payload?.title !== 'string' || typeof body.p_payload?.content !== 'string'
      || !body.p_payload.title.trim() || !body.p_payload.content.trim()
      || !['All School', 'Teachers', 'Students', 'Guardians', 'Class'].includes(body.p_audience))
      return send(400, { message: 'Invalid notice fields', code: '23514' });
    const sec = body.p_audience === 'Class' ? (fx.sections || []).find((s) => s.id === body.p_section) : null;
    if ((body.p_audience === 'Class' && !sec) || (body.p_audience !== 'Class' && body.p_section))
      return send(403, { message: 'Notice class unavailable', code: '42501' });
    const prior = (fx.notices || []).find((n) => n.id === body.p_id);
    if ((prior?.version ?? 0) !== Number(body.p_expected_version ?? 0))
      return send(400, { message: 'Notice changed; reload before retrying', code: '23514' });
    const cls = sec ? (fx.classes || []).find((c) => c.id === sec.class_id) : null;
    const saved = {
      id: body.p_id, school_id: 'revenex_demo', session_id: 'demo_2026',
      payload: {
        id: body.p_id, title: body.p_payload.title.trim(), content: body.p_payload.content.trim(),
        category: body.p_payload.category, isImportant: !!body.p_payload.isImportant,
        publishedDate: prior?.payload?.publishedDate ?? isoToLabel(istTodayIso()),
        authorName: actor.name, authorRole: actor.role,
        targetAudience: body.p_audience, schoolId: 'revenex_demo', sessionId: 'demo_2026',
        targetClass: cls ? `${cls.grade}-${sec.division}` : '',
      },
      audience: body.p_audience, section_id: body.p_section ?? null,
      version: (prior?.version ?? 0) + 1, created_by: prior?.created_by ?? actor.id,
    };
    if (prior) Object.assign(prior, saved); else (fx.notices ??= []).push(saved);
    audit(actor.id, prior ? 'UPDATE' : 'INSERT', 'notices', saved.id);
    for (const r of noticeRecipients(saved.audience, saved.section_id))
      notify(r.id, 'School notice', saved.payload.title, 'ANNOUNCEMENTS', saved.id, `notice:${saved.id}:${saved.version}`);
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
    if (action === 'create' || action === 'invite') {
      const role = body.role ?? 'TEACHER';
      const email = String(body.email ?? '').trim().toLowerCase();
      const name = String(body.name ?? '').trim();
      if (name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(400, { message: 'Enter a name and a valid email.' });
      if (!['PRINCIPAL', 'ADMIN', 'ACCOUNTANT', 'TEACHER', 'CLASS_TEACHER', 'PARENT', 'STUDENT', 'LIBRARIAN', 'TRANSPORT_MANAGER'].includes(role)) return send(400, { message: 'Unsupported role.' });
      if (fx.profiles.some((p) => String(p.email).toLowerCase() === email)) return send(409, { message: 'An account with this email already exists.' });
      const id = 'stub_user_' + Date.now().toString(36);
      fx.profiles.push({ id, school_id: 'revenex_demo', session_id: 'demo_2026', role, name, email, deactivated_at: null });
      const linked = {};
      // Same rows core.mjs linkAccount() writes for the real function.
      if ((role === 'TEACHER' || role === 'CLASS_TEACHER') && body.teacher && typeof body.teacher === 'object') {
        const t = body.teacher;
        const teacherId = `t_${id}`;
        const sections = (body.section_ids ?? []).map((sid) => (fx.sections || []).find((s) => s.id === sid)).filter(Boolean);
        if (sections.length !== (body.section_ids ?? []).length) { fx.profiles.pop(); return send(400, { message: 'Section is not in this school and session' }); }
        const assignedClasses = sections.map((s) => `${(fx.classes || []).find((c) => c.id === s.class_id)?.grade}-${s.division}`);
        (fx.teachers ??= []).push({ id: teacherId, school_id: 'revenex_demo', session_id: 'demo_2026', profile_id: id, payload: {
          id: teacherId, employeeId: String(t.employeeId ?? ''), name, dob: '', gender: String(t.gender ?? 'Unspecified'),
          department: String(t.department ?? ''), designation: String(t.designation ?? 'Teacher'), qualification: String(t.qualification ?? ''),
          email, phone: String(t.phone ?? ''), assignedClasses, subjects: Array.isArray(t.subjects) ? t.subjects.slice(0, 12) : [],
          weeklyPeriods: 0, attendancePercent: 0, experienceYears: 0, joiningDate: istTodayIso(), schoolId: 'revenex_demo', sessionId: 'demo_2026', status: 'ACTIVE' } });
        for (const s of sections) (fx.section_teachers ??= []).push({ id: `st_${teacherId}_${s.id}`, school_id: 'revenex_demo', session_id: 'demo_2026', section_id: s.id, profile_id: id });
        linked.teacher_id = teacherId;
      }
      for (const sid of body.student_ids ?? []) {
        if (!(fx.students || []).some((s) => s.id === sid)) continue;
        (fx.parent_student_links ??= []).push({ id: `link_${id}_${sid}`, school_id: 'revenex_demo', session_id: 'demo_2026', parent_id: id, student_id: sid });
      }
      if (role === 'STUDENT' && body.student_id) {
        const st = (fx.students || []).find((s) => s.id === body.student_id);
        if (st) st.profile_id = id;
      }
      (fx.audit_logs ??= []).push({ id: 'aud_' + Date.now().toString(36), school_id: 'revenex_demo', session_id: 'demo_2026', actor_id: 'p2', action: 'INSERT', table_name: 'profiles', record_id: id, created_at: new Date().toISOString() });
      return send(200, { user_id: id, role, email, linked, ...(action === 'invite' ? { invited: true } : { temporary_password: 'Stub-Temp-1234' }) });
    }
    if (action === 'resend_invitation') {
      return send(409, { message: 'Invitation resend requires a real Auth account and email in staging.' });
    }
    if (action === 'reset_password') {
      const p = fx.profiles.find((r) => r.id === body.user_id);
      if (!p) return send(404, { message: 'No such account in this school.' });
      return send(200, { user_id: p.id, email: p.email, temporary_password: 'Stub-Temp-1234' });
    }
    if (action === 'reset_mfa') {
      // STUB: Auth factors are not modelled in the mock, so there is nothing to
      // delete. The real edge function removes the target's verified factors.
      const p = fx.profiles.find((r) => r.id === body.user_id);
      if (!p) return send(404, { message: 'No such account in this school.' });
      return send(200, { user_id: p.id, email: p.email, removed_factors: 0 });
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
  // Synthetic wire contract for the allocation UI. PostgreSQL tests enforce the real authorization and capacity rules.
  if (u.pathname === '/rest/v1/rpc/assign_student_transport' && req.method === 'POST') {
    const body = (await readBody(req)) ?? {};
    const student = fx.students.find(row => row.id === body.p_student && row.session_id === 'demo_2026');
    if (!student) return send(404, { message: 'Student unavailable' });
    const allocations = (fx.transport_allocations ??= []);
    const current = allocations.find(row => row.student_id === student.id);
    const after = body.p_route ?? null;
    const before = current?.route_id ?? null;
    if (before === after) return send(200, after);
    if (before !== (body.p_expected_route ?? null)) return send(409, { message: 'Transport allocation changed. Refresh before retrying.' });
    if (String(body.p_reason ?? '').trim().length < 3) return send(400, { message: 'Enter a reason' });
    const next = (fx.transport_routes ?? []).find(row => row.id === after && row.session_id === student.session_id);
    if (after && !next) return send(404, { message: 'Route unavailable' });
    if (next && (next.payload.assignedStudents ?? 0) >= next.payload.totalCapacity) return send(409, { message: 'The route has no available seats' });
    const previous = (fx.transport_routes ?? []).find(row => row.id === before);
    if (previous) previous.payload.assignedStudents = Math.max(0, (previous.payload.assignedStudents ?? 0) - 1);
    if (current) allocations.splice(allocations.indexOf(current), 1);
    if (next) {
      next.payload.assignedStudents = (next.payload.assignedStudents ?? 0) + 1;
      allocations.push({ school_id: student.school_id, session_id: student.session_id, student_id: student.id,
        route_id: next.id, assigned_at: new Date().toISOString(), assigned_by: 'p1' });
    }
    return send(200, after);
  }
  if (u.pathname === '/rest/v1/rpc/child_transport' && req.method === 'POST') {
    const body = (await readBody(req)) ?? {};
    const linked = (fx.parent_student_links ?? []).some(row => row.parent_id === 'p5' && row.student_id === body.p_student);
    const allocation = (fx.transport_allocations ?? []).find(row => row.student_id === body.p_student);
    const route = linked && (fx.transport_routes ?? []).find(row => row.id === allocation?.route_id);
    if (!route) return send(200, null);
    const { routeNumber, routeName, vehicleNumber, stops, pickupStartTime, dropStartTime } = route.payload;
    return send(200, { routeNumber, routeName, vehicleNumber, stops, pickupStartTime, dropStartTime });
  }
  // Proposed manual scholarship wire contract. Real authorization/audit is tested in PostgreSQL.
  const scholarship = u.pathname.match(/^\/rest\/v1\/rpc\/(configure_scholarship_procedure|request_scholarship|review_scholarship|award_scholarship)$/);
  if (scholarship && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const actor = fx.profiles.find(p => p.id === callerId(req));
    const bad = message => send(400, { code: '23514', message });
    if (!actor || !['ADMIN', 'PRINCIPAL'].includes(actor.role)) return send(403, { code: '42501', message: 'Administrator required' });
    if (String(b.p_reason ?? '').trim().length < 3) return bad('Enter an action reason');
    const scope = row => row.school_id === actor.school_id && row.session_id === actor.session_id;
    const procedures = (fx.scholarship_procedures ??= []);
    const applications = (fx.scholarship_applications ??= []);
    const procedure = procedures.find(scope);
    if (scholarship[1] === 'configure_scholarship_procedure') {
      if (procedure) procedure.enabled = b.p_enabled === true;
      else procedures.push({ school_id: actor.school_id, session_id: actor.session_id, enabled: b.p_enabled === true, configured_by: actor.id });
      return send(200, null);
    }
    if (scholarship[1] === 'request_scholarship') {
      if (!procedure?.enabled) return bad('Enable the proposed procedure first');
      const existing = applications.find(a => a.id === b.p_request && scope(a));
      if (existing) return send(200, existing.id);
      if (!fx.fee_records.some(f => scope(f) && f.id === b.p_fee)) return bad('Fee record unavailable');
      const application = { id: b.p_request, school_id: actor.school_id, session_id: actor.session_id, fee_id: b.p_fee, name: b.p_name, amount: b.p_amount, reason: b.p_reason, status: 'SUBMITTED', requested_by: actor.id, requested_at: new Date().toISOString() };
      applications.push(application); return send(200, application.id);
    }
    const application = applications.find(a => a.id === b.p_request && scope(a));
    if (!application || application.requested_by === actor.id) return send(403, { code: '42501', message: 'Independent reviewer required' });
    if (scholarship[1] === 'review_scholarship') {
      if (application.status !== 'SUBMITTED') return bad('Already reviewed');
      application.status = b.p_approve ? 'APPROVED' : 'REJECTED'; application.reviewed_by = actor.id;
      return send(200, null);
    }
    if (application.status === 'AWARDED') return send(200, null);
    if (!procedure?.enabled || application.status !== 'APPROVED') return bad('Enabled procedure and approved application required');
    const fee = fx.fee_records.find(f => scope(f) && f.id === application.fee_id);
    if (!fee || Number(fee.payload.discountScholarship ?? 0) !== 0) return bad('Existing concession requires review');
    const total = ['tuitionFee', 'examFee', 'transportFee', 'labLibraryFee'].reduce((n, k) => n + Number(fee.payload[k] ?? 0), 0) - application.amount;
    if (total < Number(fee.payload.paidAmount ?? 0)) return bad('Award exceeds unpaid fees');
    Object.assign(fee.payload, { discountScholarship: application.amount, scholarshipName: application.name, totalFee: total });
    application.status = 'AWARDED'; return send(200, null);
  }

  // Transport fleet registry. Synthetic wire contract only; PostgreSQL tests enforce the real rules.
  const fleet = u.pathname.match(/^\/rest\/v1\/rpc\/(save_transport_vehicle|delete_transport_vehicle|save_transport_staff|delete_transport_staff|set_route_crew)$/);
  if (fleet && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const S = 'revenex_demo', SES = 'demo_2026';
    const bad = (m, code = '23514', status = 400) => send(status, { message: m, code });
    const revise = (table, id, action, before, after, reason) => (fx.record_revisions ??= []).push({
      id: fx.record_revisions.length + 1, school_id: S, session_id: SES, table_name: table, record_id: id,
      action, before, after, reason: reason ?? '', actor_id: 'p1', created_at: new Date().toISOString() });
    const vehicles = (fx.transport_vehicles ??= []);
    const staff = (fx.transport_staff ??= []);
    const crew = (fx.transport_route_crew ??= []);
    const name = fleet[1];
    if (name === 'save_transport_vehicle') {
      const p = b.p_payload ?? {};
      const num = String(p.vehicleNumber ?? '').trim();
      if (!num) return bad('vehicleNumber is required');
      const cap = Number(p.seatingCapacity);
      if (!Number.isInteger(cap) || cap < 1 || cap > 200) return bad('seatingCapacity must be a whole number between 1 and 200');
      const status = String(p.status ?? 'ACTIVE').toUpperCase();
      if (!['ACTIVE', 'MAINTENANCE', 'RETIRED'].includes(status)) return bad('Unknown vehicle status');
      const existing = b.p_id ? vehicles.find((v) => v.id === b.p_id) : null;
      if (b.p_id && !existing) return send(404, { message: 'Vehicle not found', code: 'P0002' });
      if (vehicles.some((v) => v.id !== existing?.id && String(v.payload.vehicleNumber).toLowerCase() === num.toLowerCase())) return bad('Another vehicle already uses that number');
      const clean = { vehicleNumber: num, registrationNumber: String(p.registrationNumber ?? ''), makeModel: String(p.makeModel ?? ''),
        seatingCapacity: cap, insuranceExpiry: p.insuranceExpiry ?? null, fitnessExpiry: p.fitnessExpiry ?? null, status, notes: String(p.notes ?? '') };
      if (existing) {
        if (status !== 'ACTIVE' && crew.some((c) => c.vehicle_id === existing.id)) return bad('Remove this vehicle from its route before retiring it');
        const before = existing.payload; existing.payload = clean;
        revise('transport_vehicles', existing.id, 'UPDATE', before, clean, b.p_reason);
        return send(200, existing);
      }
      const id = 'veh_' + Math.random().toString(36).slice(2, 10);
      const row = { id, school_id: S, session_id: SES, payload: clean };
      vehicles.push(row); revise('transport_vehicles', id, 'CREATE', null, clean, b.p_reason);
      return send(200, row);
    }
    if (name === 'delete_transport_vehicle') {
      const row = vehicles.find((v) => v.id === b.p_id);
      if (!row) return send(404, { message: 'Vehicle not found', code: 'P0002' });
      if (crew.some((c) => c.vehicle_id === row.id)) return bad('Remove this vehicle from its route first');
      if (String(b.p_reason ?? '').trim().length < 3) return bad('A reason of at least 3 characters is required');
      vehicles.splice(vehicles.indexOf(row), 1);
      revise('transport_vehicles', row.id, 'DELETE', row.payload, null, b.p_reason);
      return send(200, null);
    }
    if (name === 'save_transport_staff') {
      const p = b.p_payload ?? {};
      const staffName = String(p.name ?? '').trim();
      if (!staffName) return bad('name is required');
      const kind = String(p.staffRole ?? '').toUpperCase();
      if (!['DRIVER', 'ATTENDANT'].includes(kind)) return bad('Staff role must be DRIVER or ATTENDANT');
      const status = String(p.status ?? 'ACTIVE').toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(status)) return bad('Unknown staff status');
      const existing = b.p_id ? staff.find((s) => s.id === b.p_id) : null;
      if (b.p_id && !existing) return send(404, { message: 'Transport staff member not found', code: 'P0002' });
      const clean = { name: staffName, staffRole: kind, phone: String(p.phone ?? ''), licenseNumber: String(p.licenseNumber ?? ''),
        licenseExpiry: p.licenseExpiry ?? null, status, notes: String(p.notes ?? '') };
      if (existing) {
        if ((status !== 'ACTIVE' || kind !== existing.payload.staffRole) && crew.some((c) => c.driver_id === existing.id || c.attendant_id === existing.id))
          return bad('Remove this person from their route before changing role or status');
        const before = existing.payload; existing.payload = clean;
        revise('transport_staff', existing.id, 'UPDATE', before, clean, b.p_reason);
        return send(200, existing);
      }
      const id = 'tst_' + Math.random().toString(36).slice(2, 10);
      const row = { id, school_id: S, session_id: SES, payload: clean };
      staff.push(row); revise('transport_staff', id, 'CREATE', null, clean, b.p_reason);
      return send(200, row);
    }
    if (name === 'delete_transport_staff') {
      const row = staff.find((s) => s.id === b.p_id);
      if (!row) return send(404, { message: 'Transport staff member not found', code: 'P0002' });
      if (crew.some((c) => c.driver_id === row.id || c.attendant_id === row.id)) return bad('This person is assigned to a route. Reassign the route before removing them');
      if (String(b.p_reason ?? '').trim().length < 3) return bad('A reason of at least 3 characters is required');
      staff.splice(staff.indexOf(row), 1);
      revise('transport_staff', row.id, 'DELETE', row.payload, null, b.p_reason);
      return send(200, null);
    }
    const route = (fx.transport_routes ?? []).find((r) => r.id === b.p_route && r.session_id === SES);
    if (!route) return send(404, { message: 'Route unavailable' });
    const vehicle = b.p_vehicle ? vehicles.find((v) => v.id === b.p_vehicle) : null;
    if (b.p_vehicle && !vehicle) return send(404, { message: 'Vehicle not found' });
    const drv = b.p_driver ? staff.find((s) => s.id === b.p_driver) : null;
    if (b.p_driver && !drv) return send(404, { message: 'Driver not found' });
    const att = b.p_attendant ? staff.find((s) => s.id === b.p_attendant) : null;
    if (b.p_attendant && !att) return send(404, { message: 'Attendant not found' });
    if (drv && drv.payload.staffRole !== 'DRIVER') return bad('The selected driver is not a driver');
    if (att && att.payload.staffRole !== 'ATTENDANT') return bad('The selected attendant is not an attendant');
    if (vehicle && Number(vehicle.payload.seatingCapacity) < Number(route.payload.assignedStudents ?? 0))
      return bad('This vehicle has fewer seats than the seats in use');
    if (String(b.p_reason ?? '').trim().length < 3) return bad('A reason of at least 3 characters is required');
    const before = route.payload;
    const index = crew.findIndex((c) => c.route_id === route.id);
    const row = { school_id: S, session_id: SES, route_id: route.id, vehicle_id: vehicle?.id ?? null,
      driver_id: drv?.id ?? null, attendant_id: att?.id ?? null, assigned_by: 'p1', assigned_at: new Date().toISOString() };
    if (vehicle || drv || att) { if (index >= 0) crew[index] = row; else crew.push(row); }
    else if (index >= 0) crew.splice(index, 1);
    route.payload = { ...route.payload, vehicleNumber: vehicle?.payload.vehicleNumber ?? '', driverName: drv?.payload.name ?? '',
      driverPhone: drv?.payload.phone ?? '', attendantName: att?.payload.name ?? null };
    revise('transport_routes', route.id, 'ASSIGN', before, route.payload, b.p_reason);
    return send(200, row);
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
  // ---- proposed operator-reviewed school onboarding (submit only; decisions are operator-only) ----
  if (u.pathname === '/rest/v1/rpc/submit_school_onboarding' && req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const caller = callerId(req);
    const me = caller ? authUsers.get(caller) : null;
    if (!caller || !me) return send(401, { message: 'A confirmed sign-in is required', code: '42501' });
    if ((fx.profiles || []).some((p) => p.id === caller)) return send(409, { message: 'This account already belongs to a school', code: '23505' });
    const schoolName = String(b.p_school_name ?? '').trim();
    const sessionName = String(b.p_session_name ?? '').trim();
    const principalName = String(b.p_principal_name ?? '').trim();
    const evidence = String(b.p_ownership_evidence ?? '').trim();
    if (!/^[a-z0-9][a-z0-9_-]{2,63}$/.test(String(b.p_school_id ?? '')) || !/^[a-z0-9][a-z0-9_-]{2,95}$/.test(String(b.p_session_id ?? ''))
      || schoolName.length < 3 || schoolName.length > 160 || sessionName.length < 3 || sessionName.length > 100
      || principalName.length < 3 || principalName.length > 120 || evidence.length < 8 || evidence.length > 500)
      return send(400, { message: 'Invalid onboarding request fields', code: '22023' });
    const requests = (fx.school_onboarding_requests ??= []);
    const existing = requests.find((r) => r.requester_id === caller);
    const email = String(me.email ?? '').toLowerCase();
    const same = (r) => r.school_id === b.p_school_id && r.school_name === schoolName && r.session_id === b.p_session_id
      && r.session_name === sessionName && r.principal_name === principalName && r.principal_email === email && r.ownership_evidence === evidence;
    if (existing) {
      if (existing.state === 'ACTIVATED') return send(200, { request_id: existing.id, state: existing.state, version: existing.version, created: false, idempotent: true });
      if (existing.state === 'SUBMITTED' || existing.state === 'APPROVED') {
        if (existing.state === 'SUBMITTED' && same(existing)) return send(200, { request_id: existing.id, state: existing.state, version: existing.version, created: false, idempotent: true });
        return send(409, { message: 'An onboarding request is already pending for this account', code: '23505' });
      }
      Object.assign(existing, { school_id: b.p_school_id, school_name: schoolName, session_id: b.p_session_id, session_name: sessionName,
        principal_name: principalName, principal_email: email, ownership_evidence: evidence, state: 'SUBMITTED', decision_note: '',
        decided_by: null, decided_at: null, activated_at: null, version: existing.version + 1, updated_at: new Date().toISOString() });
      return send(200, { request_id: existing.id, state: existing.state, version: existing.version, created: false, reopened: true });
    }
    if ((fx.schools || []).some((s) => s.id === b.p_school_id) || (fx.academic_sessions || []).some((a) => a.id === b.p_session_id))
      return send(409, { message: 'That school or session ID is already in use', code: '23505' });
    const row = { id: `onb_${Date.now().toString(36)}`, requester_id: caller, school_id: b.p_school_id, school_name: schoolName,
      session_id: b.p_session_id, session_name: sessionName, principal_name: principalName, principal_email: email,
      ownership_evidence: evidence, state: 'SUBMITTED', version: 1, decision_note: '', decided_by: null, decided_at: null,
      activated_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    requests.push(row);
    return send(200, { request_id: row.id, state: row.state, version: row.version, created: true });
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
  // Storage: objects kept in memory for this run (bytes are not persisted to .state.json).
  if (u.pathname.startsWith('/storage/v1/object/sign/') && req.method === 'POST') {
    const key = decodeURIComponent(u.pathname.slice('/storage/v1/object/sign/'.length));
    if (!storageObjects.has(key)) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    return send(200, { signedURL: `/object/sign/${key}?token=mock-${Date.now()}` });
  }
  if (u.pathname.startsWith('/storage/v1/object/sign/') && req.method === 'GET') {
    const key = decodeURIComponent(u.pathname.slice('/storage/v1/object/sign/'.length));
    const obj = storageObjects.get(key);
    if (!obj) return send(404, { message: 'Object not found' });
    res.writeHead(200, { 'content-type': obj.type, 'access-control-allow-origin': '*' });
    return res.end(obj.body);
  }
  if (u.pathname.startsWith('/storage/v1/object/') && req.method === 'DELETE') {
    // remove([...]) sends DELETE /storage/v1/object/<bucket> with { prefixes: [...] }
    const bucket = decodeURIComponent(u.pathname.slice('/storage/v1/object/'.length));
    const body = (await readBody(req)) ?? {};
    const removed = [];
    for (const p of body.prefixes ?? []) if (storageObjects.delete(`${bucket}/${p}`)) removed.push({ name: p, bucket_id: bucket });
    return send(200, removed);
  }
  if (u.pathname.startsWith('/storage/v1/object/') && (req.method === 'POST' || req.method === 'PUT')) {
    const key = decodeURIComponent(u.pathname.slice('/storage/v1/object/'.length));
    if (storageObjects.has(key) && req.headers['x-upsert'] !== 'true') return send(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    const chunks = [];
    for await (const c of req) chunks.push(c);
    storageObjects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type'] ?? 'application/octet-stream' });
    return send(200, { Key: key, Id: crypto.randomUUID() });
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
      // Same as the SQL function: link each chosen PARENT profile of this school.
      for (const pid of (b.p_parent_ids ?? []).slice(0, 5)) {
        const par = (fx.profiles || []).find((p) => p.id === pid && p.role === 'PARENT' && !p.deactivated_at);
        if (!par) continue;
        const links = (fx.parent_student_links ??= []);
        if (!links.some((l) => l.parent_id === pid && l.student_id === sid))
          links.push({ id: `link_${pid}_${sid}`, school_id: S, session_id: SES, parent_id: pid, student_id: sid });
      }
      return send(200, a);
    }
  }
  // Unknown RPCs fail loudly: a silent 200 would show a fake success in the UI.
  if (u.pathname.startsWith('/rest/v1/rpc/')) return send(404, { message: 'RPC not implemented in the mock: ' + u.pathname.slice(13), code: 'PGRST202' });
  send(404, { message: 'not mocked: ' + u.pathname });
});
const PORT = Number(process.env.MOCK_PORT ?? 9999);
// ---- Realtime (Phoenix v2 JSON protocol, postgres_changes only) ----
// Same wire shape Supabase Realtime uses, so the app's live sync runs unchanged.
let WebSocketServer = null;
try { ({ WebSocketServer } = await import('ws')); } catch { console.warn('ws not installed: realtime disabled in the mock'); }
const rtClients = new Set(); // { ws, topic, bindings: [{ id, table, event }] }
let rtSeq = 0;
function broadcastChange(table, type, record) {
  for (const c of rtClients) {
    const ids = c.bindings.filter((b) => b.table === table && (b.event === '*' || b.event === type)).map((b) => b.id);
    if (!ids.length || c.ws.readyState !== 1) continue;
    c.ws.send(JSON.stringify([null, null, c.topic, 'postgres_changes',
      { ids, data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), record: record ?? {}, old_record: {}, columns: [], errors: null } }]));
  }
}
if (WebSocketServer) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/realtime/v1/websocket')) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const clients = [];
      ws.on('message', (raw) => {
        let msg; try { msg = JSON.parse(String(raw)); } catch { return; }
        const [joinRef, ref, topic, event, payload] = msg;
        const reply = (response) => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
        if (event === 'heartbeat' || event === 'access_token') return reply({});
        if (event === 'phx_join') {
          const pc = (payload?.config?.postgres_changes ?? []).map((f) => ({ ...f, id: ++rtSeq }));
          const c = { ws, topic, bindings: pc.map((f) => ({ id: f.id, table: f.table, event: f.event })) };
          rtClients.add(c); clients.push(c);
          return reply({ postgres_changes: pc.map((f) => ({ id: f.id, event: f.event, schema: f.schema, table: f.table, filter: f.filter })) });
        }
        if (event === 'phx_leave') {
          for (const c of clients.filter((x) => x.topic === topic)) rtClients.delete(c);
          return reply({});
        }
        reply({});
      });
      ws.on('close', () => { for (const c of clients) rtClients.delete(c); });
    });
  });
}
server.listen(PORT, () => console.log(`mock supabase on :${PORT} (state: ${fresh ? 'fresh from fixtures' : STATE})`));
