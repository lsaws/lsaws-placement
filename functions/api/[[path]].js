// LSAWS Placement — college placement records API. Single catch-all Pages Function on D1. Built by LSAWS.
// Roles: admin (placement head) · officer (placement team) · viewer (management, read-only) · student
import {
  HttpError, json, now, today, listEnv, rid, ID_RE, ensureSchema, readBody, audit, batchRun, parse,
  makeSession, readSession, sessionCookie, clearCookie, hashPassword, verifyPassword, needsRehash, tempPassword, checkNewPassword, rawArray, rawJson, chunk,
  verifyGoogle, rateLimit, clearRate, timingEq, countingDB,
} from '../_lib/core.js';
import {
  getSettings, putSettings, publicSettings, DEFAULT_SETTINGS, all, get, put, putStmt, del, cleanProfile, findStudent, studentForLogin,
  newStudent, assertUnique, maskSensitive, cleanDrive, newApp, moveStage, afterAppChange, afterAppsChange, syncPlacement, rawSelect, rawByIds, getMany, studentIndex, COLLEGE_OWNED, FORGE_STAGES,
} from '../_lib/domain.js';
import { FIELDS, normReg, normEmail, last10, fullName, profileCompleteness } from '../../shared/fields.js';
import { checkEligibility } from '../../shared/eligibility.js';
import { stageList, isClosed, ACTIVE_OFFER, OFFER_STATUS, PLACEMENT_STATUS, DRIVE_STATUS, CLOSED_OUTCOMES } from '../../shared/stages.js';
import { cleanStructure } from '../../shared/structure.js';
import { formHook, driveForm, intakeRoute } from '../_lib/intake.js';
import { hasRoles, roleMode, maxRoles, validRoles, roleName, roleById } from '../../shared/roles.js';
import { cleanUrl, cleanResumes } from '../../shared/resumes.js';
import { mailRoute, notifyDrive, notifyRest, createDriveForm, connectDriveForm, syncDriveForm } from '../_lib/mail.js';
import { aiStatus, aiReadJD } from '../_lib/ai.js';
import { isPast } from '../../shared/time.js';

const STAFF = ['admin', 'officer', 'viewer'];
const isStaff = (u) => u && STAFF.includes(u.role);
const canWrite = (u) => u && (u.role === 'admin' || u.role === 'officer');
const needStaff = (u) => { if (!isStaff(u)) throw new HttpError(403, 'Placement team only'); };
const needWriter = (u) => { if (!canWrite(u)) throw new HttpError(403, u?.role === 'viewer' ? 'You have view-only access' : 'Placement team only'); };
const needAdmin = (u) => { if (u?.role !== 'admin') throw new HttpError(403, 'Only the placement head (admin) can do this'); };
const needStudent = (u) => { if (u?.role !== 'student') throw new HttpError(403, 'Students only'); };
const userOut = (u) => u && ({ email: u.email, name: u.name, role: u.role, studentId: u.student_id || null, status: u.status, mustChange: !!u.must_change, created: u.created, lastLogin: u.last_login, hasPassword: !!u.pw });

async function loadUser(env, email) {
  if (!email) return null;
  const u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
  if (!u || u.status !== 'active') return null;
  return u;
}
async function startSession(env, request, u, extra = {}) {
  await env.DB.prepare('UPDATE users SET last_login=? WHERE email=?').bind(now(), u.email).run();
  return json({ ok: true, user: userOut(u), ...extra }, 200, { 'set-cookie': sessionCookie(await makeSession(env, u.email), request) });
}
async function ensureStudentUser(env, s, name) {
  const em = normEmail(s.email);
  let u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(em).first();
  if (!u) {
    await env.DB.prepare('INSERT INTO users(email,name,role,student_id,status,created) VALUES(?,?,?,?,?,?)').bind(em, name || fullName(s), 'student', s.id, 'active', now()).run();
    u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(em).first();
  }
  return u;
}

/* ================= AUTH ================= */
async function authRoutes(env, request, seg, me) {
  const action = seg[1];
  if (action === 'config' && request.method === 'GET') {
    const s = await getSettings(env);
    const admins = (await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE role='admin'").first()).n;
    return json({ settings: publicSettings(s), googleClientId: env.GOOGLE_CLIENT_ID || '', needsSetup: admins === 0, setupEnabled: !!env.SETUP_KEY });
  }
  if (action === 'me' && request.method === 'GET') return json({ user: userOut(me) });
  // team member's own profile: name (users table) + designation and phone (kv 'profile:<email>')
  if (action === 'profile' && request.method === 'PUT') {
    if (!me) throw new HttpError(401, 'Sign in first');
    if (me.role === 'student') throw new HttpError(403, 'Students edit their details on My profile');
    const b = await readBody(request);
    const name = String(b.name ?? me.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) throw new HttpError(400, 'Enter your name');
    const prof = { designation: String(b.designation || '').trim().slice(0, 80), phone: String(b.phone || '').replace(/[^\d+ -]/g, '').trim().slice(0, 20) };
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET name=? WHERE email=?').bind(name, me.email),
      env.DB.prepare('INSERT INTO kv(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,updated=excluded.updated').bind('profile:' + me.email, JSON.stringify(prof), now()),
    ]);
    await audit(env, me.email, 'profile.update', me.email);
    return json({ user: { ...userOut(me), name }, profile: prof });
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const b = await readBody(request);
  const ip = request.headers.get('cf-connecting-ip') || 'x';

  if (action === 'logout') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });

  if (action === 'login') {
    const email = normEmail(b.email);
    await rateLimit(env, 'login:' + ip + ':' + email);
    const u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    if (!u || !u.pw || !(await verifyPassword(String(b.password || ''), u.pw))) {
      if (!u && (await studentForLogin(env, email))) throw new HttpError(401, 'First time here? Use "Activate student account" below to set your password.');
      throw new HttpError(401, 'Email or password is incorrect');
    }
    if (u.status !== 'active') throw new HttpError(403, 'This account is switched off. Contact the placement cell.');
    await clearRate(env, 'login:' + ip + ':' + email);
    if (needsRehash(u.pw)) await env.DB.prepare('UPDATE users SET pw=? WHERE email=?').bind(await hashPassword(String(b.password)), u.email).run();
    return startSession(env, request, u);
  }

  if (action === 'google') {
    const g = await verifyGoogle(env, String(b.credential || ''));
    let u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(g.email).first();
    if (!u && listEnv(env.ADMIN_EMAILS).includes(g.email)) {
      await env.DB.prepare('INSERT INTO users(email,name,role,status,created) VALUES(?,?,?,?,?)').bind(g.email, g.name, 'admin', 'active', now()).run();
      u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(g.email).first();
      await audit(env, g.email, 'admin.bootstrap', g.email);
    }
    if (!u) {
      const s = await studentForLogin(env, g.email);
      if (!s) throw new HttpError(403, `${g.email} is not registered with the placement cell. Sign in with the email you gave the college, or contact the placement team.`);
      if (normEmail(s.email) !== g.email) throw new HttpError(403, `Please sign in with your registered email (${s.email}).`);
      u = await ensureStudentUser(env, s, g.name);
    }
    if (u.status !== 'active') throw new HttpError(403, 'This account is switched off. Contact the placement cell.');
    return startSession(env, request, u);
  }

  if (action === 'activate') {
    const email = normEmail(b.email);
    await rateLimit(env, 'act:' + ip, 10);
    checkNewPassword(b.password);
    const s = await studentForLogin(env, email);
    const ok = s && normReg(s.regNo) === normReg(b.regNo) && last10(s.mobile) && last10(s.mobile) === last10(b.mobile);
    if (!ok) throw new HttpError(400, 'Those details do not match our records. Check your registered email, register number and mobile number, or contact the placement cell.');
    if (normEmail(s.email) !== email) throw new HttpError(400, `Use your registered email (${s.email}).`);
    const existing = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    if (existing && existing.pw) throw new HttpError(409, 'This account is already activated. Sign in, or ask the placement cell to reset your password.');
    const u = existing || (await ensureStudentUser(env, s));
    await env.DB.prepare('UPDATE users SET pw=?,must_change=0 WHERE email=?').bind(await hashPassword(b.password), email).run();
    await audit(env, email, 'student.activate', s.regNo);
    return startSession(env, request, { ...u, pw: 'x' });
  }

  if (action === 'setup') {
    if (!env.SETUP_KEY) throw new HttpError(400, 'SETUP_KEY is not configured on the server');
    await rateLimit(env, 'setup:' + ip, 6);
    if (!timingEq(String(b.setupKey || ''), String(env.SETUP_KEY))) throw new HttpError(403, 'Setup key is incorrect');
    const email = normEmail(b.email);
    const admins = listEnv(env.ADMIN_EMAILS);
    if (admins.length && !admins.includes(email)) throw new HttpError(403, 'This email is not listed in ADMIN_EMAILS');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
    checkNewPassword(b.password);
    await env.DB.prepare("INSERT INTO users(email,name,role,pw,status,created) VALUES(?,?,'admin',?,'active',?) ON CONFLICT(email) DO UPDATE SET role='admin',pw=excluded.pw,status='active'").bind(email, String(b.name || email).slice(0, 80), await hashPassword(b.password), now()).run();
    await audit(env, email, 'admin.setup', email);
    return startSession(env, request, await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first());
  }

  if (action === 'password') {
    if (!me) throw new HttpError(401, 'Sign in first');
    checkNewPassword(b.next);
    if (me.pw && !me.must_change && !(await verifyPassword(String(b.current || ''), me.pw))) throw new HttpError(400, 'Current password is incorrect');
    await env.DB.prepare('UPDATE users SET pw=?,must_change=0 WHERE email=?').bind(await hashPassword(b.next), me.email).run();
    await audit(env, me.email, 'password.change', me.email);
    return json({ ok: true });
  }
  throw new HttpError(404, 'Not found');
}

/* ================= STAFF ================= */
// Data loads in pages: bootstrap sends settings, team and counts; the browser then fetches each table
// in pages of up to 300 records, in parallel. Every request stays far inside the 10 ms CPU budget,
// however large the database grows. Records are assembled as JSON text by SQLite (no parse/stringify here).
const DATA_TABLES = ['students', 'drives', 'apps', 'offers', 'companies', 'notices', 'requests', 'intake'];
function dataSelect(table, me) {
  if (table === 'students' && me.role === 'viewer') {
    const mask = (k) => `'$.${k}', CASE WHEN coalesce(json_extract(data,'$.${k}'),'')='' THEN '' ELSE '••••'||substr(json_extract(data,'$.${k}'),-4) END`;
    return `json_set(data,'$.id',id,${['aadhaar', 'pan', 'passport'].map(mask).join(',')})`;
  }
  if (table === 'requests') return "json_set(data,'$.id',id,'$.studentId',student_id)";
  if (table === 'intake') return "json_set(data,'$.id',id,'$.driveId',drive_id)";
  return rawSelect(table);
}
async function bootstrap(env, me) {
  const [settings, users, profs, ...counts] = await Promise.all([
    getSettings(env),
    env.DB.prepare('SELECT email,name,role,student_id,status,pw IS NOT NULL AS haspw,must_change,created,last_login FROM users').raw(),
    env.DB.prepare("SELECT substr(k,9),v FROM kv WHERE k LIKE 'profile:%'").raw(),
    ...DATA_TABLES.map((t) => env.DB.prepare(`SELECT COUNT(*) FROM ${t}`).raw()),
  ]);
  const accounts = {};
  const team = [];
  for (const [email, name, role, sid, status, haspw, mc, created, last] of users) {
    if (role === 'student') accounts[sid] = { active: status === 'active', password: !!haspw, lastLogin: last };
    else team.push({ email, name, role, status, mustChange: !!mc, created, lastLogin: last, hasPassword: !!haspw });
  }
  const pm = new Map(profs.map(([e, v]) => { try { return [e, JSON.parse(v)]; } catch { return [e, {}]; } }));
  for (const t of team) Object.assign(t, { designation: pm.get(t.email)?.designation || '', phone: pm.get(t.email)?.phone || '' });
  return json({ me: userOut(me), settings, team, accounts, counts: Object.fromEntries(DATA_TABLES.map((t, i) => [t, counts[i][0][0]])), pageSize: 300 });
}
async function dataPage(env, me, table, url) {
  if (!DATA_TABLES.includes(table)) throw new HttpError(404, 'Not found');
  const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);
  const limit = Math.min(300, Math.max(1, parseInt(url.searchParams.get('limit') || '300', 10) || 300));
  const rows = await rawArray(env, `SELECT ${dataSelect(table, me)} FROM ${table} ORDER BY rowid LIMIT ? OFFSET ?`, [limit, offset]);
  return new Response(rows, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

async function studentRoutes(env, request, seg, me, settings) {
  const id = seg[1];
  const m = request.method;
  if (!id && m === 'POST') {
    needWriter(me);
    const b = await readBody(request);
    const rec = newStudent(cleanProfile(b), 'manual');
    rec.batch = rec.batch || settings.currentBatch;
    await assertUnique(env, rec);
    await put(env, 'students', rec);
    await audit(env, me.email, 'student.create', rec.regNo);
    return json({ student: rec });
  }
  if (id === 'bulk' && m === 'POST') {
    needWriter(me);
    const b = await readBody(request);
    const ids = (b.ids || []).filter((x) => ID_RE.test(x)).slice(0, 3000);
    if (b.delete === true) {
      needAdmin(me);
      const stmts = [];
      for (const c of chunk(ids, 90)) { const ph = c.map(() => '?').join(','); for (const [t, col] of [['students', 'id'], ['apps', 'student_id'], ['offers', 'student_id'], ['requests', 'student_id']]) stmts.push(env.DB.prepare(`DELETE FROM ${t} WHERE ${col} IN (${ph})`).bind(...c)); stmts.push(env.DB.prepare(`DELETE FROM users WHERE role='student' AND student_id IN (${ph})`).bind(...c)); }
      await batchRun(env, stmts);
      await audit(env, me.email, 'student.bulk-delete', `${ids.length} students`);
      return json({ deleted: ids });
    }
    // Changes are applied inside SQLite with json_set: no record parsing in the Worker.
    const sets = [], vals = [];
    if ('locked' in b) { sets.push("'$.locked', json(?)"); vals.push(b.locked ? 'true' : 'false'); }
    if ('verified' in b) { sets.push("'$.verified', json(?)"); vals.push(b.verified ? 'true' : 'false'); }
    if (b.placementStatus && PLACEMENT_STATUS.includes(b.placementStatus)) { sets.push("'$.placementStatus', ?", "'$.statusManual', json(?)"); vals.push(b.placementStatus, ['Placed', 'Unplaced'].includes(b.placementStatus) ? 'false' : 'true'); }
    if (b.batch) { sets.push("'$.batch', ?"); vals.push(String(b.batch).slice(0, 20)); }
    if (!sets.length) throw new HttpError(400, 'Nothing to change');
    const t = now();
    await batchRun(env, chunk(ids, 80).map((c) => env.DB.prepare(`UPDATE students SET data=json_set(data,${sets.join(',')},'$.updated',?), updated=? WHERE id IN (${c.map(() => '?').join(',')})`).bind(...vals, t, t, ...c)));
    if (b.placementStatus && ['Placed', 'Unplaced'].includes(b.placementStatus)) await syncPlacement(env, ids);
    await audit(env, me.email, 'student.bulk', `${ids.length} students`, JSON.stringify({ locked: b.locked, verified: b.verified, placementStatus: b.placementStatus, batch: b.batch }));
    return rawJson({}, { students: await rawByIds(env, 'students', ids) });
  }
  if (id === 'import' && m === 'POST') {
    needWriter(me);
    const b = await readBody(request);
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 400) : [];
    const overwrite = !!b.overwrite;
    const idx = await studentIndex(env);
    // pass 1: match rows to existing ids without loading records
    const plan = rows.map((raw, i) => { const p = cleanProfile(raw); const reg = normReg(p.regNo); const ex = reg && (idx.byReg.get(reg) || (p.email && idx.byEmail.get(normEmail(p.email)))); return { i, raw, p, reg, exId: ex?.id }; });
    const existing = new Map((await getMany(env, 'students', plan.map((x) => x.exId))).map((x) => [x.id, x]));
    let created = 0, updated = 0; const skipped = []; const touched = new Map();
    const emailsSeen = new Set(idx.byEmail.keys());
    const localReg = new Map(), localEmail = new Map();
    for (const { i, raw, p, reg, exId } of plan) {
      if (!reg) { skipped.push({ row: i + 2, reason: 'No register number' }); continue; }
      let s = (exId && (touched.get(exId) || existing.get(exId))) || localReg.get(reg) || (p.email && localEmail.get(normEmail(p.email)));
      if (s) {
        for (const [k, v] of Object.entries(p)) if (v !== '' && v !== null && (overwrite || s[k] === '' || s[k] == null)) s[k] = v;
        if (raw.placementStatus && PLACEMENT_STATUS.includes(raw.placementStatus)) s.placementStatus = raw.placementStatus;
        if (!touched.has(s.id)) updated++;
        s.updated = now();
      } else {
        if (p.email && emailsSeen.has(normEmail(p.email))) { skipped.push({ row: i + 2, reason: `Email ${p.email} already used by another student — imported without email` }); p.email = ''; }
        s = newStudent(p, raw.source || 'import'); s.batch = s.batch || settings.currentBatch; created++;
        if (s.email) emailsSeen.add(normEmail(s.email));
      }
      touched.set(s.id, s); localReg.set(normReg(s.regNo), s); if (s.email) localEmail.set(normEmail(s.email), s);
    }
    await batchRun(env, [...touched.values()].map((x) => putStmt(env, 'students', x)));
    await audit(env, me.email, 'student.import', `${created} new, ${updated} updated`);
    return json({ created, updated, skipped, students: [...touched.values()] });
  }
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'Not found');
  const s = await get(env, 'students', id);
  if (!s) throw new HttpError(404, 'Student not found');
  if (seg[2] === 'reset-password' && m === 'POST') {
    needWriter(me);
    const pw = tempPassword();
    const em = normEmail(s.email);
    if (!em) throw new HttpError(400, 'This student has no email on record');
    const u = await ensureStudentUser(env, s);
    await env.DB.prepare('UPDATE users SET pw=?,must_change=1,status=? WHERE email=?').bind(await hashPassword(pw), 'active', u.email).run();
    await audit(env, me.email, 'student.reset-password', s.regNo);
    return json({ tempPassword: pw, email: em });
  }
  if (seg[2] === 'account' && m === 'POST') {
    needWriter(me);
    const b = await readBody(request);
    await env.DB.prepare("UPDATE users SET status=? WHERE student_id=? AND role='student'").bind(b.active ? 'active' : 'disabled', id).run();
    await audit(env, me.email, b.active ? 'student.account-on' : 'student.account-off', s.regNo);
    return json({ ok: true });
  }
  if (seg[2] === 'note' && m === 'POST') {
    needWriter(me);
    const b = await readBody(request);
    const text = String(b.text || '').trim().slice(0, 2000);
    if (!text) throw new HttpError(400, 'Note is empty');
    s.notes = [{ id: rid('n'), text, by: me.name || me.email, at: now() }, ...(s.notes || [])].slice(0, 200);
    s.updated = now(); await put(env, 'students', s);
    return json({ student: s });
  }
  if (m === 'PATCH') {
    needWriter(me);
    const b = await readBody(request);
    const oldEmail = normEmail(s.email);
    Object.assign(s, cleanProfile(b));
    if ('locked' in b) s.locked = !!b.locked;
    if ('verified' in b) s.verified = !!b.verified;
    if (b.placementStatus && PLACEMENT_STATUS.includes(b.placementStatus)) { s.placementStatus = b.placementStatus; s.statusManual = !['Placed', 'Unplaced'].includes(b.placementStatus); }
    s.updated = now();
    await assertUnique(env, s);
    await put(env, 'students', s);
    const newEmail = normEmail(s.email);
    if (oldEmail && newEmail && oldEmail !== newEmail) {
      // carry the login over to the new email
      await env.DB.prepare("UPDATE users SET email=? WHERE email=? AND role='student'").bind(newEmail, oldEmail).run().catch(() => {});
    }
    if ('placementStatus' in b) await syncPlacement(env, [s.id]);
    await audit(env, me.email, 'student.update', s.regNo, Object.keys(b).join(','));
    return json({ student: await get(env, 'students', id) });
  }
  if (m === 'DELETE') {
    needAdmin(me);
    await batchRun(env, [env.DB.prepare('DELETE FROM students WHERE id=?').bind(id), env.DB.prepare('DELETE FROM apps WHERE student_id=?').bind(id), env.DB.prepare('DELETE FROM offers WHERE student_id=?').bind(id), env.DB.prepare('DELETE FROM requests WHERE student_id=?').bind(id), env.DB.prepare("DELETE FROM users WHERE student_id=? AND role='student'").bind(id)]);
    await audit(env, me.email, 'student.delete', s.regNo);
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function simpleCrud(env, request, seg, me, table, clean, label) {
  const id = seg[1], m = request.method;
  needWriter(me);
  if (!id && m === 'POST') {
    const b = await readBody(request);
    const rec = { ...clean(b, {}), id: rid(table[0]), created: now(), by: me.email };
    await put(env, table, rec); await audit(env, me.email, `${label}.create`, rec.name || rec.title || rec.id);
    return json({ record: rec });
  }
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'Not found');
  const rec = await get(env, table, id);
  if (!rec) throw new HttpError(404, `${label} not found`);
  if (m === 'PATCH') { const b = await readBody(request); const out = { ...clean(b, rec), id, updated: now() }; await put(env, table, out); await audit(env, me.email, `${label}.update`, out.name || out.title || id); return json({ record: out }); }
  if (m === 'DELETE') { await del(env, table, id); await audit(env, me.email, `${label}.delete`, rec.name || rec.title || id); return json({ ok: true }); }
  throw new HttpError(405, 'Method not allowed');
}
const cleanCompany = (b, base) => {
  const d = { ...base };
  for (const k of ['name', 'industry', 'website', 'city', 'type', 'notes']) if (k in b) d[k] = String(b[k] ?? '').slice(0, k === 'notes' ? 4000 : 200);
  if ('contacts' in b) d.contacts = (Array.isArray(b.contacts) ? b.contacts : []).slice(0, 20).map((c) => ({ name: String(c.name || '').slice(0, 100), role: String(c.role || '').slice(0, 100), email: normEmail(c.email), phone: String(c.phone || '').slice(0, 30) }));
  if (!d.name) throw new HttpError(400, 'Company name is required');
  return d;
};
const cleanNotice = (b, base) => {
  const d = { ...base };
  for (const k of ['title', 'body', 'link']) if (k in b) d[k] = String(b[k] ?? '').slice(0, k === 'body' ? 6000 : 300);
  if ('pinned' in b) d.pinned = !!b.pinned;
  if ('audience' in b) d.audience = { courses: (b.audience?.courses || []).slice(0, 10), batches: (b.audience?.batches || []).slice(0, 10) };
  if ('published' in b) d.published = !!b.published;
  d.date = d.date || today();
  if (!d.title) throw new HttpError(400, 'Title is required');
  return d;
};
const cleanOffer = (b, base) => {
  const d = { ...base };
  for (const k of ['studentId', 'driveId', 'companyId', 'company', 'role', 'ctc', 'type', 'offerDate', 'joiningDate', 'letter', 'location', 'remarks']) if (k in b) d[k] = String(b[k] ?? '').slice(0, 500);
  if ('status' in b) { if (!OFFER_STATUS.includes(b.status)) throw new HttpError(400, 'Unknown offer status'); d.status = b.status; }
  d.status = d.status || 'Offered';
  if (!d.studentId) throw new HttpError(400, 'Student is required');
  if (!d.company) throw new HttpError(400, 'Company is required');
  return d;
};

async function driveRoutes(env, request, seg, me, settings) {
  const id = seg[1], m = request.method;
  needWriter(me);
  if (!id && m === 'POST') {
    const b = await readBody(request);
    const d = cleanDrive({ stages: FORGE_STAGES, showStatus: true, allowWithdraw: true, status: 'Draft', eligibility: { placedPolicy: settings.defaultPlacedPolicy, batches: settings.currentBatch ? [settings.currentBatch] : [] }, ...b });
    if (!d.companyName && !d.title) throw new HttpError(400, 'Company or title is required');
    if (!d.companyId && d.companyName) { const c = (await all(env, 'companies')).find((x) => String(x.name).trim().toLowerCase() === d.companyName.trim().toLowerCase()); if (c) d.companyId = c.id; }
    const rec = { ...d, id: rid('d'), created: now(), by: me.email };
    await put(env, 'drives', rec); await audit(env, me.email, 'drive.create', `${rec.companyName} ${rec.role}`);
    return json({ drive: rec });
  }
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'Not found');
  const drive = await get(env, 'drives', id);
  if (!drive) throw new HttpError(404, 'Opportunity not found');

  if (seg[2] === 'form' && seg[3] === 'sync' && m === 'POST') { needWriter(me); return syncDriveForm(env, drive, me, new URL(request.url).origin); }
  if (seg[2] === 'form' && seg[3] === 'connect' && m === 'POST') { needWriter(me); return connectDriveForm(env, request, drive, me, new URL(request.url).origin); }
  if (seg[2] === 'form' && seg[3] === 'create' && m === 'POST') { needWriter(me); return createDriveForm(env, drive, me, new URL(request.url).origin); }
  if (seg[2] === 'form' && m === 'POST') return driveForm(env, request, drive, me);
  if (seg[2] === 'notify' && m === 'POST') return notifyDrive(env, request, drive, me, new URL(request.url).origin);
  if (seg[2] === 'notify-rest' && m === 'POST') return notifyRest(env, drive, me, new URL(request.url).origin);
  if (seg[2] === 'applicants' && m === 'POST') {
    // add students (team-sourced) or import rows
    const b = await readBody(request);
    const existing = new Map((await env.DB.prepare('SELECT id,student_id,data FROM apps WHERE drive_id=?').bind(id).all()).results.map((r) => [r.student_id, { ...parse(r), id: r.id }]));
    const stmts = []; const added = []; const updatedApps = []; const notFound = []; const createdStudents = [];
    const stages = stageList(drive);
    const pickStage = (v) => { const t = String(v || '').trim().toLowerCase(); if (!t) return ''; return [...stages, ...CLOSED_OUTCOMES].find((x) => x.toLowerCase() === t) || ''; };
    if (Array.isArray(b.studentIds)) {
      for (const sid of b.studentIds.slice(0, 3000)) {
        if (!ID_RE.test(sid) || existing.has(sid)) continue;
        const a = newApp(drive, sid, pickStage(b.stage) || undefined, 'team', me.email, b.extra || {});
        stmts.push(putStmt(env, 'apps', a)); added.push(a); existing.set(sid, a);
      }
    }
    if (Array.isArray(b.rows)) {
      const { byReg, byEmail, byMob } = await studentIndex(env);
      for (const [i, r] of b.rows.slice(0, 400).entries()) {
        let s = byReg.get(normReg(r.regNo)) || byEmail.get(normEmail(r.email)) || byMob.get(last10(r.mobile));
        if (!s && b.createMissing && normReg(r.regNo)) {
          const p = cleanProfile(r.profile || {});
          p.regNo = r.regNo;
          if (p.email && byEmail.has(normEmail(p.email))) p.email = '';
          s = newStudent(p, `drive import: ${drive.companyName || drive.title}`);
          s.batch = s.batch || ''; stmts.push(putStmt(env, 'students', s)); createdStudents.push(s);
          byReg.set(normReg(s.regNo), { id: s.id }); if (s.email) byEmail.set(normEmail(s.email), { id: s.id });
        }
        if (!s) { notFound.push({ row: r.row || i + 2, regNo: r.regNo || '', name: r.name || '', email: r.email || '' }); continue; }
        const st = pickStage(r.stage);
        let a = existing.get(s.id);
        if (a) {
          if (st && st !== a.stage) moveStage(a, st, me.email, 'import');
          a.answers = { ...(a.answers || {}), ...(r.answers || {}) };
          if (r.remarks) a.remarks = String(r.remarks).slice(0, 1000);
          if (r.attendance) a.attendance = String(r.attendance).slice(0, 60);
          stmts.push(putStmt(env, 'apps', a)); updatedApps.push(a);
        } else {
          a = newApp(drive, s.id, st || undefined, r.source || 'import', me.email, { answers: r.answers || {}, remarks: String(r.remarks || '').slice(0, 1000), attendance: String(r.attendance || '').slice(0, 60), ...(r.appliedAt ? { created: String(r.appliedAt) } : {}) });
          stmts.push(putStmt(env, 'apps', a)); added.push(a); existing.set(s.id, a);
        }
      }
    }
    await batchRun(env, stmts);
    const changedS = await afterAppsChange(env, [...added, ...updatedApps], new Map([[drive.id, drive]]), me.email);
    await audit(env, me.email, 'drive.applicants', `${drive.companyName} ${drive.role}`, `${added.length} added, ${updatedApps.length} updated, ${notFound.length} not found`);
    return rawJson({ added: added.map(({ snapshot, ...a }) => a), updated: updatedApps.map(({ snapshot, ...a }) => a), notFound, createdStudents: createdStudents.map((x) => ({ id: x.id, regNo: x.regNo })) }, { offers: await rawArray(env, `SELECT ${rawSelect('offers')} FROM offers`), students: await rawByIds(env, 'students', [...changedS, ...createdStudents.map((x) => x.id)]) });
  }

  if (m === 'PATCH') {
    const b = await readBody(request);
    const out = { ...cleanDrive(b, drive), id, updated: now() };
    if (out.status && !DRIVE_STATUS.includes(out.status)) throw new HttpError(400, 'Unknown status');
    if (b.status === 'Open' && drive.status !== 'Open') out.publishedAt = out.publishedAt || now();
    await put(env, 'drives', out);
    await audit(env, me.email, 'drive.update', `${out.companyName} ${out.role}`, Object.keys(b).join(','));
    return json({ drive: out });
  }
  if (m === 'DELETE') {
    needAdmin(me);
    const sids = (await env.DB.prepare('SELECT student_id FROM apps WHERE drive_id=?').bind(id).all()).results.map((r) => r.student_id);
    await batchRun(env, [env.DB.prepare('DELETE FROM drives WHERE id=?').bind(id), env.DB.prepare('DELETE FROM apps WHERE drive_id=?').bind(id), env.DB.prepare("DELETE FROM offers WHERE drive_id=? AND json_extract(data,'$.auto')=1 AND json_extract(data,'$.status')='Offered'").bind(id), env.DB.prepare('DELETE FROM intake WHERE drive_id=?').bind(id)]);
    await syncPlacement(env, sids);
    await audit(env, me.email, 'drive.delete', `${drive.companyName} ${drive.role}`);
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function appRoutes(env, request, seg, me) {
  needWriter(me);
  const m = request.method;
  const b = await readBody(request);
  const offersRaw = () => rawArray(env, `SELECT ${rawSelect('offers')} FROM offers`);
  if (seg[1] === 'bulk' && m === 'POST') {
    const ids = (b.ids || []).filter((x) => ID_RE.test(x)).slice(0, 3000);
    // light read: no record parsing
    const light = [];
    for (const c of chunk(ids, 90)) for (const [aid, did, sid, stage, role] of await env.DB.prepare(`SELECT id, drive_id, student_id, json_extract(data,'$.stage'), json_extract(data,'$.role') FROM apps WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c).raw()) light.push({ id: aid, driveId: did, studentId: sid, stage, role: 'role' in b ? String(b.role || '') : role || '' });
    const drives = new Map((await all(env, 'drives')).map((x) => [x.id, x]));
    const t = now();
    if (b.remove) {
      const stmts = [];
      for (const c of chunk(light.map((a) => a.id), 90)) stmts.push(env.DB.prepare(`DELETE FROM apps WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c));
      for (const a of light) stmts.push(env.DB.prepare("DELETE FROM offers WHERE student_id=? AND drive_id=? AND json_extract(data,'$.auto')=1 AND json_extract(data,'$.status')='Offered'").bind(a.studentId, a.driveId));
      await batchRun(env, stmts);
      const sids = await syncPlacement(env, light.map((a) => a.studentId));
      await audit(env, me.email, 'app.remove', `${light.length} applications`);
      return rawJson({ apps: [], removed: light.map((a) => a.id) }, { offers: await offersRaw(), students: await rawByIds(env, 'students', sids) });
    }
    if (b.stage) for (const a of light) { const d = drives.get(a.driveId); if (!d || ![...stageList(d), ...CLOSED_OUTCOMES].includes(b.stage)) throw new HttpError(400, `“${b.stage}” is not a round of ${d?.companyName || 'this opportunity'}`); }
    const sets = [], vals = [];
    if (b.stage) {
      sets.push("'$.stage', ?", "'$.history', json_insert(coalesce(json_extract(data,'$.history'),'[]'),'$[#]',json(?))");
      vals.push(b.stage, JSON.stringify({ stage: b.stage, at: t, by: me.email, ...(b.note ? { note: String(b.note).slice(0, 300) } : {}) }));
    }
    if ('attendance' in b) { sets.push("'$.attendance', ?"); vals.push(String(b.attendance || '').slice(0, 60)); }
    if ('remarks' in b) { sets.push("'$.remarks', ?"); vals.push(String(b.remarks || '').slice(0, 1000)); }
    if ('role' in b) {
      for (const a of light) { const d = drives.get(a.driveId); if (b.role && !roleById(d, b.role)) throw new HttpError(400, `That role is not part of ${d?.companyName || 'this opportunity'}`); }
      sets.push("'$.role', ?"); vals.push(String(b.role || ''));
    }
    if (!sets.length) throw new HttpError(400, 'Nothing to change');
    // only touch apps whose stage actually changes (keeps history clean)
    const target = b.stage ? light.filter((a) => a.stage !== b.stage || 'attendance' in b || 'remarks' in b || 'role' in b) : light;
    const stageIds = b.stage ? new Set(light.filter((a) => a.stage !== b.stage).map((a) => a.id)) : new Set();
    const stmts = [];
    if (b.stage) {
      const move = target.filter((a) => stageIds.has(a.id)).map((a) => a.id);
      const other = target.filter((a) => !stageIds.has(a.id)).map((a) => a.id);
      for (const c of chunk(move, 80)) stmts.push(env.DB.prepare(`UPDATE apps SET data=json_set(data,${sets.join(',')},'$.updated',?), updated=? WHERE id IN (${c.map(() => '?').join(',')})`).bind(...vals, t, t, ...c));
      const sets2 = sets.slice(2), vals2 = vals.slice(2);
      if (sets2.length) for (const c of chunk(other, 80)) stmts.push(env.DB.prepare(`UPDATE apps SET data=json_set(data,${sets2.join(',')},'$.updated',?), updated=? WHERE id IN (${c.map(() => '?').join(',')})`).bind(...vals2, t, t, ...c));
    } else for (const c of chunk(target.map((a) => a.id), 80)) stmts.push(env.DB.prepare(`UPDATE apps SET data=json_set(data,${sets.join(',')},'$.updated',?), updated=? WHERE id IN (${c.map(() => '?').join(',')})`).bind(...vals, t, t, ...c));
    await batchRun(env, stmts);
    const sids = b.stage ? await afterAppsChange(env, light.map((a) => ({ ...a, stage: b.stage })), drives, me.email) : [];
    await audit(env, me.email, 'app.bulk', `${light.length} applications`, b.stage || '');
    return rawJson({ removed: [] }, { apps: await rawByIds(env, 'apps', light.map((a) => a.id)), offers: await offersRaw(), students: await rawByIds(env, 'students', sids) });
  }
  const id = seg[1];
  if (!ID_RE.test(id || '') || m !== 'PATCH') throw new HttpError(404, 'Not found');
  const r = await env.DB.prepare('SELECT id,drive_id,student_id,data FROM apps WHERE id=?').bind(id).first();
  if (!r) throw new HttpError(404, 'Application not found');
  const a = { ...parse(r), id };
  const d = await get(env, 'drives', a.driveId);
  if (b.stage) { if (![...stageList(d), ...CLOSED_OUTCOMES].includes(b.stage)) throw new HttpError(400, 'Unknown stage'); moveStage(a, b.stage, me.email, b.note); }
  for (const k of ['attendance', 'remarks', 'feedback', 'interviewAt']) if (k in b) a[k] = String(b[k] || '').slice(0, 2000);
  if ('role' in b) { if (b.role && !roleById(d, b.role)) throw new HttpError(400, 'Unknown role'); a.role = b.role || ''; if (a.role && !(a.roles || []).includes(a.role)) a.roles = [...(a.roles || []), a.role]; }
  if ('roles' in b) { a.roles = validRoles(d, b.roles); if (a.role && !a.roles.includes(a.role)) a.role = a.roles[0] || ''; if (!a.role) a.role = a.roles[0] || ''; }
  a.updated = now();
  await put(env, 'apps', a);
  const sids = await afterAppChange(env, a, d, me.email);
  await audit(env, me.email, 'app.update', a.id, b.stage || '');
  const { snapshot, ...out } = a;
  return rawJson({ app: out }, { offers: await offersRaw(), students: await rawByIds(env, 'students', sids) });
}

async function teamRoutes(env, request, seg, me) {
  needAdmin(me);
  const m = request.method, b = await readBody(request);
  if (!seg[1] && m === 'POST') {
    const email = normEmail(b.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
    if (!['admin', 'officer', 'viewer'].includes(b.role)) throw new HttpError(400, 'Choose a role');
    const ex = await env.DB.prepare('SELECT role FROM users WHERE email=?').bind(email).first();
    if (ex) throw new HttpError(409, ex.role === 'student' ? 'This email belongs to a student account' : 'This person is already on the team');
    const pw = tempPassword();
    await env.DB.prepare('INSERT INTO users(email,name,role,pw,status,must_change,created) VALUES(?,?,?,?,?,1,?)').bind(email, String(b.name || email).slice(0, 80), b.role, await hashPassword(pw), 'active', now()).run();
    await audit(env, me.email, 'team.add', email, b.role);
    return json({ tempPassword: pw });
  }
  const email = normEmail(decodeURIComponent(seg[1] || ''));
  const u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
  if (!u || u.role === 'student') throw new HttpError(404, 'Team member not found');
  if (email === me.email && (m === 'DELETE' || (b.role && b.role !== 'admin') || b.status === 'disabled')) throw new HttpError(400, 'You cannot remove or downgrade yourself');
  if (m === 'PATCH') {
    if (b.role && ['admin', 'officer', 'viewer'].includes(b.role)) await env.DB.prepare('UPDATE users SET role=? WHERE email=?').bind(b.role, email).run();
    if (b.status && ['active', 'disabled'].includes(b.status)) await env.DB.prepare('UPDATE users SET status=? WHERE email=?').bind(b.status, email).run();
    if (b.name) await env.DB.prepare('UPDATE users SET name=? WHERE email=?').bind(String(b.name).slice(0, 80), email).run();
    let tp;
    if (b.resetPassword) { tp = tempPassword(); await env.DB.prepare('UPDATE users SET pw=?,must_change=1 WHERE email=?').bind(await hashPassword(tp), email).run(); }
    await audit(env, me.email, 'team.update', email, JSON.stringify({ role: b.role, status: b.status, reset: !!b.resetPassword }));
    return json({ ok: true, tempPassword: tp });
  }
  if (m === 'DELETE') { await env.DB.prepare('DELETE FROM users WHERE email=?').bind(email).run(); await audit(env, me.email, 'team.remove', email); return json({ ok: true }); }
  throw new HttpError(405, 'Method not allowed');
}

async function workbookImport(env, request, me, settings) {
  needWriter(me);
  const b = await readBody(request);
  const report = { companies: 0, drives: 0, apps: 0, offers: 0, notFound: [] };
  const stmts = [];
  // companies (by name)
  const companies = await all(env, 'companies');
  const cByName = new Map(companies.map((c) => [String(c.name).trim().toLowerCase(), c]));
  const companyFor = (name) => {
    const k = String(name || '').trim().toLowerCase(); if (!k) return null;
    let c = cByName.get(k);
    if (!c) { c = { id: rid('c'), name: String(name).trim(), contacts: [], created: now(), by: me.email }; cByName.set(k, c); stmts.push(putStmt(env, 'companies', c)); report.companies++; }
    return c;
  };
  for (const c of b.companies || []) { const x = companyFor(c.name); if (x) { Object.assign(x, cleanCompany({ ...x, ...c }, x)); stmts.push(putStmt(env, 'companies', x)); } }
  // drives (by key = company + role)
  const drives = await all(env, 'drives');
  const dKey = (co, role) => `${String(co || '').trim().toLowerCase()}|${String(role || '').trim().toLowerCase()}`;
  const dByKey = new Map(drives.map((d) => [dKey(d.companyName, d.role), d]));
  for (const rawIn of b.drives || []) {
    const raw = Object.fromEntries(Object.entries(rawIn || {}).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)));
    const c = companyFor(raw.companyName);
    const k = dKey(raw.companyName, raw.role);
    const base = dByKey.get(k);
    const d = { ...cleanDrive({ stages: FORGE_STAGES, showStatus: true, allowWithdraw: true, type: 'Full-time', status: 'Draft', eligibility: { placedPolicy: settings.defaultPlacedPolicy }, ...(base || {}), ...raw, companyId: c?.id || '' }, base || {}), id: base?.id || rid('d'), created: base?.created || now(), importKey: raw.importKey || '' };
    dByKey.set(k, d); stmts.push(putStmt(env, 'drives', d)); report.drives++;
  }
  await batchRun(env, stmts.splice(0));
  // applications (the browser sends these in chunks; ids only are read, records only for rows being updated)
  if ((b.applications || []).length > 400 || (b.offers || []).length > 400) throw new HttpError(413, 'Send at most 400 applications or offers per request');
  const { byReg, byEmail } = await studentIndex(env);
  const pairs = new Map((await env.DB.prepare('SELECT drive_id, student_id, id FROM apps').raw()).map(([did, sid, aid]) => [`${did}|${sid}`, aid]));
  const needIds = [];
  for (const r of b.applications || []) { const d = dByKey.get(dKey(r.companyName, r.role)); const s = byReg.get(normReg(r.regNo)) || byEmail.get(normEmail(r.email)); const aid = d && s && pairs.get(`${d.id}|${s.id}`); if (aid) needIds.push(aid); }
  const existingApps = new Map((await getMany(env, 'apps', needIds)).map((a) => [`${a.driveId}|${a.studentId}`, a]));
  const touched = [];
  for (const r of b.applications || []) {
    const d = dByKey.get(dKey(r.companyName, r.role));
    const s = byReg.get(normReg(r.regNo)) || byEmail.get(normEmail(r.email));
    if (!d || !s) { report.notFound.push({ regNo: r.regNo, company: r.companyName, reason: !d ? 'opportunity not found' : 'student not found' }); continue; }
    const stages = [...stageList(d), ...CLOSED_OUTCOMES];
    const st = stages.find((x) => x.toLowerCase() === String(r.stage || '').trim().toLowerCase()) || '';
    let a = existingApps.get(`${d.id}|${s.id}`);
    if (a) { if (st) moveStage(a, st, me.email, 'import'); }
    else { a = newApp(d, s.id, st || undefined, r.source || 'import', me.email); existingApps.set(`${d.id}|${s.id}`, a); }
    if (r.history && Array.isArray(r.history)) a.history = r.history;
    else if (st && CLOSED_OUTCOMES.includes(st) && r.lastRound) {
      const lr = stageList(d).find((x) => x.toLowerCase() === String(r.lastRound).trim().toLowerCase());
      if (lr) a.history = [{ stage: lr, at: now(), by: me.email, note: 'import' }, { stage: st, at: now(), by: me.email, note: 'import' }];
    }
    if (r.answers) a.answers = { ...(a.answers || {}), ...r.answers };
    if (r.attendance) a.attendance = String(r.attendance).slice(0, 60);
    if (r.remarks) a.remarks = String(r.remarks).slice(0, 1000);
    if (r.appliedAt) { a.created = String(r.appliedAt); if (a.history?.length === 1) a.history[0].at = String(r.appliedAt); }
    stmts.push(putStmt(env, 'apps', a)); touched.push(a); report.apps++;
  }
  // offers
  for (const r of b.offers || []) {
    const s = byReg.get(normReg(r.regNo)) || byEmail.get(normEmail(r.email));
    if (!s) { report.notFound.push({ regNo: r.regNo, company: r.company, reason: 'student not found (offer)' }); continue; }
    const c = companyFor(r.company);
    const d = dByKey.get(dKey(r.company, r.role));
    stmts.push(putStmt(env, 'offers', { ...cleanOffer({ ...r, studentId: s.id, companyId: c?.id || '', driveId: d?.id || '' }, {}), id: rid('o'), created: now(), by: me.email }));
    report.offers++;
  }
  await batchRun(env, stmts);
  // auto offers for applications at/after the offer stage
  await afterAppsChange(env, touched, new Map([...dByKey.values()].map((x) => [x.id, x])), me.email);
  if ((b.offers || []).length) await syncPlacement(env, (b.offers || []).map((r) => (byReg.get(normReg(r.regNo)) || byEmail.get(normEmail(r.email)))?.id));
  await audit(env, me.email, 'import.workbook', `${report.drives} drives, ${report.apps} applications, ${report.offers} offers`);
  return json(report);
}

async function staff(env, request, seg, me) {
  needStaff(me);
  const settings = await getSettings(env);
  const top = seg[0], m = request.method;
  if (top === 'bootstrap' && m === 'GET') return bootstrap(env, me);
  if (top === 'data' && m === 'GET') return dataPage(env, me, seg[1], new URL(request.url));
  if (top === 'students') return studentRoutes(env, request, seg, me, settings);
  if (top === 'drives') return driveRoutes(env, request, seg, me, settings);
  if (top === 'apps') return appRoutes(env, request, seg, me);
  if (top === 'companies' && seg[2] === 'logo') {
    needWriter(me);
    const c = await get(env, 'companies', seg[1]);
    if (!c) throw new HttpError(404, 'Company not found');
    if (m === 'DELETE') { await env.DB.prepare('DELETE FROM assets WHERE id=?').bind('logo:' + c.id).run(); c.logoV = ''; await put(env, 'companies', c); return json({ record: c }); }
    const b = await readBody(request);
    const mt = String(b.dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/);
    if (!mt) throw new HttpError(400, 'Upload a PNG, JPG, WebP or SVG image');
    if (mt[2].length > 400000) throw new HttpError(413, 'Logo must be under 300 KB');
    await env.DB.prepare('INSERT INTO assets(id,mime,data,updated) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated=excluded.updated').bind('logo:' + c.id, mt[1], mt[2], now()).run();
    c.logoV = String(Date.now()); await put(env, 'companies', c);
    await audit(env, me.email, 'company.logo', c.name);
    return json({ record: c });
  }
  if (top === 'companies') return simpleCrud(env, request, seg, me, 'companies', cleanCompany, 'company');
  if (top === 'notices') return simpleCrud(env, request, seg, me, 'notices', cleanNotice, 'notice');
  if (top === 'offers') {
    const before = seg[1] && ID_RE.test(seg[1]) ? await get(env, 'offers', seg[1]) : null;
    const res = await simpleCrud(env, request, seg, me, 'offers', cleanOffer, 'offer');
    const body = await res.clone().json();
    const sids = await syncPlacement(env, [body.record?.studentId, before?.studentId]);
    return rawJson(body, { students: await rawByIds(env, 'students', sids) });
  }
  if (top === 'requests' && m === 'PATCH') {
    needWriter(me);
    const id = seg[1]; const b = await readBody(request);
    const r = await env.DB.prepare('SELECT id,student_id,data FROM requests WHERE id=?').bind(id).first();
    if (!r) throw new HttpError(404, 'Request not found');
    const rec = { ...parse(r), id, studentId: r.student_id, status: ['Open', 'Done', 'Declined'].includes(b.status) ? b.status : 'Open', reply: String(b.reply || '').slice(0, 2000), resolvedBy: me.email, resolvedAt: now() };
    await put(env, 'requests', rec);
    if (b.unlock) await env.DB.prepare("UPDATE students SET data=json_set(data,'$.locked',json('false'),'$.updated',?), updated=? WHERE id=?").bind(now(), now(), r.student_id).run();
    await audit(env, me.email, 'request.' + rec.status.toLowerCase(), id);
    return rawJson({ request: rec }, { students: b.unlock ? await rawByIds(env, 'students', [r.student_id]) : null });
  }
  if (top === 'mail') return mailRoute(env, request, me);
  if (top === 'ai' && seg[1] === 'status' && m === 'GET') return aiStatus(env);
  if (top === 'ai' && seg[1] === 'jd' && m === 'POST') { needWriter(me); return aiReadJD(env, request); }
  if (top === 'intake' && m === 'PATCH') { needWriter(me); return intakeRoute(env, request, seg[1], me); }
  if (top === 'team') return teamRoutes(env, request, seg, me);
  if (top === 'settings' && m === 'PUT') {
    needAdmin(me);
    const b = await readBody(request);
    const cur = await getSettings(env), d = DEFAULT_SETTINGS(env);
    const out = { ...cur };
    for (const k of Object.keys(d)) if (k in b) out[k] = b[k];
    out.orgName = String(out.orgName || d.orgName).slice(0, 120); out.shortName = String(out.shortName || d.shortName).slice(0, 20); out.unit = String(out.unit || '').slice(0, 60); out.portalName = String(out.portalName || d.portalName).slice(0, 80);
    if (!/^#[0-9a-fA-F]{6}$/.test(out.accent)) out.accent = d.accent;
    const img = (v, label) => { if (!v) return; if (/^https:\/\/[^\s"'<>]{4,500}$/.test(v)) return; if (String(v).length > 700000 || !/^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(v)) throw new HttpError(400, `${label} must be a PNG, JPG, SVG or WebP under 500 KB, or an https:// link`); };
    img(out.logo, 'Logo'); img(out.icon, 'Icon'); img(out.loginImage, 'Sign-in photo');
    out.structure = cleanStructure(out.structure);
    for (const k of ['address', 'website', 'contactEmail']) out[k] = String(out[k] || '').slice(0, 200);
    if (out.sourceUrl && !/^https:\/\/\S{4,500}$/.test(String(out.sourceUrl))) out.sourceUrl = d.sourceUrl;
    out.batches = (Array.isArray(out.batches) ? out.batches : []).map((x) => String(x).trim().slice(0, 20)).filter(Boolean);
    out.studentEditable = (Array.isArray(out.studentEditable) ? out.studentEditable : []).filter((k) => FIELDS.some((f) => f.key === k) && !COLLEGE_OWNED.includes(k));
    await putSettings(env, out); await audit(env, me.email, 'settings.update', '', Object.keys(b).join(','));
    return json({ settings: out });
  }
  if (top === 'audit' && m === 'GET') {
    const rows = (await env.DB.prepare('SELECT ts,actor,action,target,detail FROM audit ORDER BY id DESC LIMIT 500').all()).results;
    return json({ rows });
  }
  if (top === 'import-workbook' && m === 'POST') return workbookImport(env, request, me, settings);
  if (top === 'restore' && m === 'POST') {
    needAdmin(me);
    const b = await readBody(request);
    if (!['lsaws-placement', 'abbs-placement'].includes(b.app)) throw new HttpError(400, 'This is not a backup file from this app');
    if (['students', 'drives', 'apps', 'offers', 'companies', 'notices', 'requests'].reduce((n, t) => n + (Array.isArray(b[t]) ? b[t].length : 0), 0) > 500) throw new HttpError(413, 'Send the backup in parts of up to 500 records');
    const stmts = [];
    for (const t of ['students', 'drives', 'apps', 'offers', 'companies', 'notices', 'requests']) {
      if (!Array.isArray(b[t])) continue;
      if (b.replace) stmts.push(env.DB.prepare(`DELETE FROM ${t}`));
      for (const r of b[t]) if (r && ID_RE.test(r.id || '')) stmts.push(putStmt(env, t, r));
    }
    await batchRun(env, stmts);
    if (b.settings) await putSettings(env, { ...DEFAULT_SETTINGS(env), ...b.settings });
    await audit(env, me.email, 'backup.restore', b.replace ? 'replace' : 'merge');
    return json({ ok: true });
  }
  throw new HttpError(404, 'Not found');
}

/* ================= STUDENT PORTAL ================= */
function deadlinePassed(d) { return !!d.deadline && isPast(d.deadline); }
function studentDriveView(d, me, app, elig) {
  const visible = ['Open', 'Applications closed', 'In progress', 'Completed'].includes(d.status);
  return {
    id: d.id, companyName: d.companyName, title: d.title, role: d.role, type: d.type, location: d.location, workMode: d.workMode, ctc: d.ctc, ctcText: d.ctcText, stipend: d.stipend, bond: d.bond,
    deadline: d.deadline, driveDate: d.driveDate, venue: d.venue, mode: d.mode, description: d.description, process: d.process, jdLink: d.jdLink, openings: d.openings, jd: d.jd || null, companyId: d.companyId || '', logoV: d._logoV || '', website: d._website || '',
    status: d.status, stages: stageList(d), questions: d.questions || [], eligibility: { ...(d.eligibility || {}), include: [], exclude: [] }, rounds: d.rounds || {},
    open: d.status === 'Open' && !deadlinePassed(d), eligible: elig.ok, reasons: elig.reasons, visible,
    allowWithdraw: d.allowWithdraw !== false,
    roles: (d.roles || []).map(({ id, name, ctc, openings, note }) => ({ id, name, ctc, openings, note })), roleMode: roleMode(d), maxRoles: maxRoles(d),
  };
}
function studentAppView(a, d) {
  const show = d?.showStatus !== false;
  return { id: a.id, driveId: a.driveId, created: a.created, source: a.source, answers: a.answers || {}, stage: show ? a.stage : (isClosed(a.stage) && a.stage === 'Withdrawn' ? 'Withdrawn' : 'Applied'), hidden: !show, history: show ? (a.history || []).map((h) => ({ stage: h.stage, at: h.at })) : [], attendance: show ? a.attendance : '', roles: a.roles || [], role: show ? (a.role || '') : ((a.roles || [])[0] || ''), resumeUrl: a.resumeUrl || '', resumeLabel: a.resumeLabel || '' };
}
async function portal(env, me) {
  const s = await get(env, 'students', me.student_id);
  if (!s) throw new HttpError(404, 'Your student record was not found. Contact the placement cell.');
  const settings = await getSettings(env);
  const [drives, appsR, offersR, notices, reqR] = await Promise.all([
    all(env, 'drives'),
    env.DB.prepare('SELECT id,drive_id,student_id,data FROM apps WHERE student_id=?').bind(s.id).all(),
    env.DB.prepare('SELECT id,student_id,drive_id,data FROM offers WHERE student_id=?').bind(s.id).all(),
    all(env, 'notices'),
    env.DB.prepare('SELECT id,student_id,data FROM requests WHERE student_id=?').bind(s.id).all(),
  ]);
  const apps = appsR.results.map((r) => ({ ...parse(r), id: r.id }));
  const offers = offersR.results.map((r) => ({ ...parse(r), id: r.id }));
  const active = offers.filter((o) => ACTIVE_OFFER.includes(o.status)).length;
  const appBy = new Map(apps.map((a) => [a.driveId, a]));
  const dById = new Map(drives.map((d) => [d.id, d]));
  const cos = new Map((await all(env, 'companies')).map((c) => [c.id, c]));
  const cosByName = new Map([...cos.values()].map((c) => [String(c.name).trim().toLowerCase(), c]));
  for (const d of drives) { const c = cos.get(d.companyId) || cosByName.get(String(d.companyName || '').trim().toLowerCase()); if (c) { d.companyId = d.companyId || c.id; d._logoV = c.logoV || ''; d._website = c.website || ''; } }
  const list = drives.filter((d) => ['Open', 'Applications closed', 'In progress', 'Completed'].includes(d.status) || appBy.has(d.id))
    .map((d) => studentDriveView(d, me, appBy.get(d.id), checkEligibility(s, d.eligibility, { offers: active, drive: d })))
    .filter((d) => d.visible || appBy.has(d.id));
  const editable = settings.profileEditOpen && !s.locked ? settings.studentEditable : [];
  const notes = notices.filter((n) => n.published !== false && (!n.audience?.courses?.length || n.audience.courses.includes(s.course)) && (!n.audience?.batches?.length || n.audience.batches.includes(s.batch)));
  const { notes: _n, statusManual: _m, ...profile } = s;
  return {
    me: userOut(me), settings: { ...publicSettings(settings), structure: settings.structure, allowStudentWithdraw: settings.allowStudentWithdraw, studentOfferResponse: settings.studentOfferResponse, requireCompleteProfile: settings.requireCompleteProfile },
    profile, editable, editWindowOpen: !!settings.profileEditOpen, locked: !!s.locked, completeness: profileCompleteness(s),
    drives: list, apps: apps.map((a) => studentAppView(a, dById.get(a.driveId))), offers: offers.map(({ by, auto, ...o }) => o), notices: notes.sort((a, b) => (b.pinned - a.pinned) || String(b.date).localeCompare(String(a.date))),
    requests: reqR.results.map((r) => ({ ...parse(r), id: r.id })),
  };
}
async function studentApi(env, request, seg, me) {
  needStudent(me);
  const top = seg[1], m = request.method;
  if (top === 'portal' && m === 'GET') return json(await portal(env, me));
  const s = await get(env, 'students', me.student_id);
  if (!s) throw new HttpError(404, 'Student record not found');
  const settings = await getSettings(env);
  if (top === 'resumes' && m === 'PUT') {
    const b = await readBody(request);
    s.resumes = cleanResumes(b.resumes);
    let note = '';
    if (b.main !== undefined) {
      const url = cleanUrl(b.main);
      const canMain = settings.profileEditOpen && !s.locked && (settings.studentEditable || []).includes('resumeUrl');
      if (url && url !== s.resumeUrl) { if (!canMain) throw new HttpError(403, 'Your main resume is locked by the placement cell. You can still keep other versions and pick them when applying.'); s.resumeUrl = url; s.verified = false; note = 'main resume'; }
    }
    s.updated = now();
    await put(env, 'students', s);
    await audit(env, me.email, 'student.resumes', s.regNo, `${s.resumes.length} saved${note ? ', changed ' + note : ''}`);
    return json(await portal(env, me));
  }
  if (top === 'profile' && m === 'PATCH') {
    if (!settings.profileEditOpen) throw new HttpError(403, 'Profile editing is closed by the placement cell right now');
    if (s.locked) throw new HttpError(403, 'Your profile is locked by the placement cell. Use "Request a correction" to ask for changes.');
    const b = await readBody(request);
    const clean = cleanProfile(b, settings.studentEditable);
    const changed = Object.keys(clean).filter((k) => String(clean[k]) !== String(s[k] ?? ''));
    Object.assign(s, clean); s.updated = now(); s.verified = changed.length ? false : s.verified;
    s.history = [{ at: now(), by: 'student', fields: changed }, ...(s.history || [])].slice(0, 50);
    await put(env, 'students', s);
    if (changed.length) await audit(env, me.email, 'student.self-edit', s.regNo, changed.join(','));
    return json(await portal(env, me));
  }
  if (top === 'apply' && m === 'POST') {
    const did = seg[2];
    const d = ID_RE.test(did || '') && (await get(env, 'drives', did));
    if (!d) throw new HttpError(404, 'Opportunity not found');
    if (d.status !== 'Open') throw new HttpError(400, 'Applications are not open for this opportunity');
    if (deadlinePassed(d)) throw new HttpError(400, 'The deadline for this opportunity has passed');
    const ex = await env.DB.prepare('SELECT id,data FROM apps WHERE drive_id=? AND student_id=?').bind(d.id, s.id).first();
    const prev = ex ? { ...parse(ex), id: ex.id } : null;
    const b = await readBody(request);
    if (prev && prev.stage !== 'Withdrawn') {
      // already applied: while applications are open the student may change the role choice and/or the resume sent
      if (!b.changeRoles && !b.changeResume) throw new HttpError(409, 'You have already applied');
      if (isClosed(prev.stage)) throw new HttpError(400, 'This application is closed');
      const notes = [];
      if (b.changeRoles) {
        if (!hasRoles(d)) throw new HttpError(400, 'This opportunity has no roles to choose');
        const ids = validRoles(d, b.roles);
        if (!ids.length) throw new HttpError(400, 'Choose a role');
        prev.roles = ids; if (!ids.includes(prev.role)) prev.role = ids[0];
        notes.push('changed role choice: ' + ids.map((x) => roleName(d, x)).join(' > '));
      }
      if (b.changeResume) {
        const url = cleanUrl(b.resumeUrl);
        if (!url) throw new HttpError(400, 'Paste a full resume link starting with https://');
        prev.resumeUrl = url; prev.resumeLabel = String(b.resumeLabel || '').slice(0, 60);
        notes.push('changed resume' + (prev.resumeLabel ? ': ' + prev.resumeLabel : ''));
      }
      prev.updated = now();
      prev.history = [...(prev.history || []), { stage: prev.stage, at: now(), by: me.email, note: notes.join('; ') }];
      await put(env, 'apps', prev);
      await audit(env, me.email, 'student.app-change', `${d.companyName} ${d.role}`, `${s.regNo}: ${notes.join('; ')}`);
      return json(await portal(env, me));
    }
    const chosenCv = cleanUrl(b.resumeUrl);
    if (b.resumeUrl && !chosenCv) throw new HttpError(400, 'The resume link must be a full link starting with https://');
    const offers = (await env.DB.prepare('SELECT data FROM offers WHERE student_id=?').bind(s.id).all()).results.map(parse).filter((o) => o && ACTIVE_OFFER.includes(o.status)).length;
    const el = checkEligibility({ ...s, resumeUrl: s.resumeUrl || chosenCv }, d.eligibility, { offers, drive: d });
    if (!el.ok) throw new HttpError(403, 'Not eligible: ' + el.reasons.join('; '));
    if (settings.requireCompleteProfile) { const c = profileCompleteness({ ...s, resumeUrl: s.resumeUrl || chosenCv }); if (c.pct < 100) throw new HttpError(400, 'Complete your profile first. Missing: ' + c.missing.join(', ')); }
    const answers = {};
    for (const q of d.questions || []) {
      const v = String(b.answers?.[q.id] ?? '').trim().slice(0, 2000);
      if (q.required && !v) throw new HttpError(400, `Please answer: ${q.label}`);
      answers[q.id] = v;
    }
    const snapshot = Object.fromEntries(FIELDS.filter((f) => !f.sensitive).map((f) => [f.key, s[f.key] ?? '']));
    const roleIds = hasRoles(d) ? validRoles(d, b.roles) : [];
    if (hasRoles(d) && !roleIds.length) throw new HttpError(400, roleMode(d) === 'multi' ? 'Choose at least one role' : 'Choose a role');
    let a;
    if (prev) { a = prev; moveStage(a, stageList(d).includes('Applied') ? 'Applied' : stageList(d)[0], me.email, 're-applied'); a.answers = answers; a.snapshot = snapshot; a.source = 'student'; }
    else a = newApp(d, s.id, undefined, 'student', me.email, { answers, snapshot });
    if (roleIds.length) { a.roles = roleIds; a.role = roleIds[0]; }
    // the resume sent with this application (kept even if the profile resume changes later)
    a.resumeUrl = chosenCv || s.resumeUrl || ''; a.resumeLabel = chosenCv && chosenCv !== s.resumeUrl ? String(b.resumeLabel || 'Uploaded for this application').slice(0, 60) : 'Main resume';
    await put(env, 'apps', a);
    if (settings.lockOnApply && !s.locked) { s.locked = true; s.updated = now(); await put(env, 'students', s); }
    await audit(env, me.email, 'student.apply', `${d.companyName} ${d.role}`, s.regNo);
    return json(await portal(env, me));
  }
  if (top === 'withdraw' && m === 'POST') {
    const did = seg[2];
    const d = await get(env, 'drives', did);
    const ex = await env.DB.prepare('SELECT id,data FROM apps WHERE drive_id=? AND student_id=?').bind(did, s.id).first();
    if (!d || !ex) throw new HttpError(404, 'Application not found');
    if (!settings.allowStudentWithdraw || d.allowWithdraw === false) throw new HttpError(403, 'Withdrawal is not allowed for this opportunity. Contact the placement cell.');
    const a = { ...parse(ex), id: ex.id };
    const first = stageList(d).slice(0, 2);
    if (!['Applied', 'Profile Submitted', ...first].includes(a.stage)) throw new HttpError(400, 'You can withdraw only before shortlisting. Contact the placement cell.');
    moveStage(a, 'Withdrawn', me.email, 'withdrawn by student'); await put(env, 'apps', a);
    await audit(env, me.email, 'student.withdraw', `${d.companyName} ${d.role}`, s.regNo);
    return json(await portal(env, me));
  }
  if (top === 'requests' && m === 'POST') {
    const b = await readBody(request);
    const message = String(b.message || '').trim().slice(0, 2000);
    if (!message) throw new HttpError(400, 'Describe what needs to change');
    const open = (await env.DB.prepare('SELECT data FROM requests WHERE student_id=?').bind(s.id).all()).results.map(parse).filter((r) => r?.status === 'Open').length;
    if (open >= 3) throw new HttpError(429, 'You already have 3 open requests. Wait for the placement cell to respond.');
    const rec = { id: rid('r'), studentId: s.id, type: String(b.type || 'Profile correction').slice(0, 60), fields: (b.fields || []).slice(0, 20), message, status: 'Open', created: now() };
    await put(env, 'requests', rec);
    await audit(env, me.email, 'student.request', s.regNo);
    return json(await portal(env, me));
  }
  if (top === 'offers' && m === 'POST') {
    if (!settings.studentOfferResponse) throw new HttpError(403, 'Offer responses are handled by the placement cell');
    const r = await env.DB.prepare('SELECT id,student_id,drive_id,data FROM offers WHERE id=? AND student_id=?').bind(seg[2], s.id).first();
    if (!r) throw new HttpError(404, 'Offer not found');
    const b = await readBody(request);
    const o = { ...parse(r), id: r.id };
    if (o.status !== 'Offered') throw new HttpError(400, 'This offer has already been answered');
    o.status = b.decision === 'accept' ? 'Accepted' : 'Declined'; o.respondedAt = now();
    await put(env, 'offers', o); await syncPlacement(env, [s.id]);
    await audit(env, me.email, 'student.offer-' + o.status.toLowerCase(), o.company, s.regNo);
    return json(await portal(env, me));
  }
  throw new HttpError(404, 'Not found');
}

/* ================= ENTRY ================= */
export async function onRequest(context) {
  const counter = { n: 0 };
  const res = await handle({ ...context, env: context.env.COUNT_QUERIES === '1' ? { ...context.env, DB: countingDB(context.env.DB, counter) } : context.env });
  if (context.env.COUNT_QUERIES === '1') { res.headers.set('x-db-queries', String(counter.n)); }
  return res;
}
async function handle(context) {
  const { request, env, params } = context;
  try {
    await ensureSchema(env);
    const seg = [].concat(params.path || []).map(String);
    const email = await readSession(env, request);
    const me = await loadUser(env, email);
    if (seg[0] === 'auth') return await authRoutes(env, request, seg, me);
    if (seg[0] === 'hooks' && seg[1] === 'form') return await formHook(env, request, seg[2]);
    if (!me) throw new HttpError(401, 'Please sign in');
    if (me.must_change && !(seg[0] === 'auth')) {
      // allow portal/bootstrap reads so the UI can show the change-password screen
      if (request.method !== 'GET') throw new HttpError(403, 'Set a new password first');
    }
    if (seg[0] === 'logo' && request.method === 'GET') {
      const r = await env.DB.prepare('SELECT mime,data FROM assets WHERE id=?').bind('logo:' + seg[1]).first();
      if (!r) return new Response('Not found', { status: 404 });
      const bin = Uint8Array.from(atob(r.data), (ch) => ch.charCodeAt(0));
      return new Response(bin, { headers: { 'content-type': r.mime, 'cache-control': 'private, max-age=604800', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });
    }
    if (seg[0] === 'me') return await studentApi(env, request, seg, me);
    return await staff(env, request, seg, me);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    return json({ error: e.message || 'Server error' }, status);
  }
}
