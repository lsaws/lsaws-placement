// Domain logic: settings, records, placement status sync, offer automation.
import { HttpError, now, today, parse, rid, batchRun, chunk } from './core.js';
import { FIELDS, FIELD, normalizeValue, normReg, normEmail, DEFAULT_STUDENT_EDITABLE, COLLEGE_OWNED } from '../../shared/fields.js';
import { stageList, reachedOffer, isClosed, ACTIVE_OFFER, FORGE_STAGES } from '../../shared/stages.js';
import { DEFAULT_ELIGIBILITY } from '../../shared/eligibility.js';
import { starterStructure } from '../../shared/structure.js';

// Generic edition: each college's starting branding and structure come from Cloudflare variables.
// Anything the admin saves in Settings is stored in the database and takes priority.
const httpsOrEmpty = (v) => (/^https:\/\/\S{4,500}$/.test(String(v || '').trim()) ? String(v).trim() : '');
export const DEFAULT_SETTINGS = (env = {}) => {
  const currentBatch = String(env.CURRENT_BATCH || '').trim();
  const programmes = String(env.PROGRAMMES || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
  return {
    orgName: String(env.ORG_NAME || 'Your College').trim().slice(0, 120),
    shortName: String(env.ORG_SHORT || 'College').trim().slice(0, 20),
    unit: String(env.ORG_UNIT || 'Placement Cell').trim().slice(0, 60),
    portalName: String(env.PORTAL_NAME || `${String(env.ORG_SHORT || 'College').trim()} Placement Management Portal`).trim().slice(0, 80),
    accent: (() => { const c = String(env.BRAND_COLOR || '').trim().replace(/^#?/, '#'); return /^#[0-9a-fA-F]{6}$/.test(c) ? c.toUpperCase() : '#1F4E79'; })(),
    logo: httpsOrEmpty(env.LOGO_URL),
    icon: httpsOrEmpty(env.ICON_URL),
    loginImage: httpsOrEmpty(env.LOGIN_IMAGE_URL),
    address: String(env.ORG_ADDRESS || '').slice(0, 200),
    website: String(env.ORG_WEBSITE || '').slice(0, 200),
    contactEmail: String(env.CONTACT_EMAIL || '').slice(0, 200),
    // AGPL-3.0 §13: users of a networked copy can reach its source. Point this at your fork if you change the code.
    sourceUrl: httpsOrEmpty(env.SOURCE_URL) || 'https://github.com/lsaws/lsaws-placement',
    structure: starterStructure(currentBatch, programmes),
    batches: currentBatch ? [currentBatch] : [],
    currentBatch,
    profileEditOpen: true,
    studentEditable: DEFAULT_STUDENT_EDITABLE,
    lockOnApply: false,
    requireCompleteProfile: false,
    studentOfferResponse: false,
    allowStudentWithdraw: true,
    defaultPlacedPolicy: 'block',
    studentDomains: '',
  };
};

export async function getSettings(env) {
  const r = await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind('settings').first();
  const d = DEFAULT_SETTINGS(env);
  if (!r) return d;
  try { return { ...d, ...JSON.parse(r.v) }; } catch { return d; }
}
export async function putSettings(env, s) {
  await env.DB.prepare('INSERT INTO kv(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,updated=excluded.updated').bind('settings', JSON.stringify(s), now()).run();
}
export const publicSettings = (s) => ({ orgName: s.orgName, portalName: s.portalName, shortName: s.shortName, unit: s.unit, accent: s.accent, logo: s.logo, icon: s.icon, loginImage: s.loginImage, address: s.address, website: s.website, contactEmail: s.contactEmail, sourceUrl: s.sourceUrl });

/* ---------- generic table access ---------- */
export async function all(env, table) {
  const cols = table === 'apps' ? 'id,drive_id,student_id,data' : table === 'offers' ? 'id,student_id,drive_id,data' : table === 'requests' ? 'id,student_id,data' : 'id,data';
  return (await env.DB.prepare(`SELECT ${cols} FROM ${table}`).all()).results.map((r) => ({ ...parse(r), id: r.id }));
}
export async function get(env, table, id) {
  const r = await env.DB.prepare(`SELECT id,data FROM ${table} WHERE id=?`).bind(id).first();
  return r ? { ...parse(r), id: r.id } : null;
}
export function putStmt(env, table, rec) {
  const d = JSON.stringify(rec), t = now();
  switch (table) {
    case 'students': return env.DB.prepare('INSERT INTO students(id,reg_no,email,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET reg_no=excluded.reg_no,email=excluded.email,data=excluded.data,updated=excluded.updated').bind(rec.id, normReg(rec.regNo) || null, normEmail(rec.email) || null, d, t);
    case 'apps': return env.DB.prepare('INSERT INTO apps(id,drive_id,student_id,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').bind(rec.id, rec.driveId, rec.studentId, d, t);
    case 'offers': return env.DB.prepare('INSERT INTO offers(id,student_id,drive_id,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET student_id=excluded.student_id,drive_id=excluded.drive_id,data=excluded.data,updated=excluded.updated').bind(rec.id, rec.studentId, rec.driveId || null, d, t);
    case 'requests': return env.DB.prepare('INSERT INTO requests(id,student_id,data,updated) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').bind(rec.id, rec.studentId, d, t);
    default: return env.DB.prepare(`INSERT INTO ${table}(id,data,updated) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated`).bind(rec.id, d, t);
  }
}
export const put = (env, table, rec) => putStmt(env, table, rec).run();
export const del = (env, table, id) => env.DB.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id).run();

/* ---------- students ---------- */
// Clean an incoming profile patch. allowed = list of keys the caller may set (null = all profile keys).
export function cleanProfile(patch, allowed = null) {
  const out = {};
  for (const [k, v] of Object.entries(patch || {})) {
    if (!FIELD[k]) continue;
    if (allowed && !allowed.includes(k)) continue;
    let val = normalizeValue(k, v);
    if (typeof val === 'string') val = val.slice(0, FIELD[k].type === 'textarea' ? 4000 : 500);
    out[k] = val;
  }
  return out;
}
export async function findStudent(env, { regNo, email, mobile }) {
  const reg = normReg(regNo);
  if (reg) { const r = await env.DB.prepare('SELECT id,data FROM students WHERE reg_no=?').bind(reg).first(); if (r) return { ...parse(r), id: r.id }; }
  const em = normEmail(email);
  if (em) { const r = await env.DB.prepare('SELECT id,data FROM students WHERE email=?').bind(em).first(); if (r) return { ...parse(r), id: r.id }; }
  return null;
}
export async function studentForLogin(env, email) {
  const em = normEmail(email);
  const r = await env.DB.prepare('SELECT id,data FROM students WHERE email=?').bind(em).first();
  if (r) return { ...parse(r), id: r.id };
  // fall back to alternative email
  const x = await env.DB.prepare("SELECT id,data FROM students WHERE lower(trim(json_extract(data,'$.altEmail')))=? LIMIT 1").bind(em).first();
  return x ? { ...parse(x), id: x.id } : null;
}
export function newStudent(profile, source = 'manual') {
  return { id: rid('s'), ...profile, placementStatus: 'Unplaced', statusManual: false, locked: false, verified: false, source, notes: [], created: now(), updated: now() };
}
export async function assertUnique(env, rec) {
  const reg = normReg(rec.regNo);
  if (!reg) throw new HttpError(400, 'Register number is required');
  const r = await env.DB.prepare('SELECT id FROM students WHERE reg_no=? AND id<>?').bind(reg, rec.id).first();
  if (r) throw new HttpError(409, `Register number ${reg} already belongs to another student`);
  const em = normEmail(rec.email);
  if (em) { const e = await env.DB.prepare('SELECT id FROM students WHERE email=? AND id<>?').bind(em, rec.id).first(); if (e) throw new HttpError(409, `Email ${em} already belongs to another student`); }
}
export function maskSensitive(s) {
  const o = { ...s };
  for (const f of FIELDS) if (f.sensitive && o[f.key]) o[f.key] = '••••' + String(o[f.key]).slice(-4);
  return o;
}

/* ---------- drives ---------- */
import { cleanRoles, roleById } from '../../shared/roles.js';
import { normDeadline } from '../../shared/time.js';
export function cleanDrive(b, base = {}) {
  const d = { ...base };
  const str = (k, max = 300) => { if (k in b) d[k] = String(b[k] ?? '').slice(0, max); };
  ['title', 'role', 'location', 'workMode', 'ctc', 'ctcText', 'stipend', 'bond', 'deadline', 'driveDate', 'venue', 'mode', 'type', 'status', 'companyId', 'companyName', 'hrName', 'hrEmail', 'hrPhone', 'jdLink', 'openings', 'received'].forEach((k) => str(k));
  str('description', 12000); str('process', 4000); str('remarks', 2000); str('internalNotes', 4000);
  if ('deadline' in b) d.deadline = normDeadline(b.deadline); // 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm', IST
  if ('jd' in b && b.jd && typeof b.jd === 'object') {
    const j = {};
    for (const k of ['about', 'overview', 'responsibilities', 'requirements', 'perks', 'timings', 'documents', 'reporting', 'education', 'experience']) j[k] = String(b.jd[k] ?? '').slice(0, 8000);
    j.skills = (Array.isArray(b.jd.skills) ? b.jd.skills : String(b.jd.skills || '').split(',')).map((x) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 40);
    d.jd = j;
  }
  if ('eligibility' in b) d.eligibility = { ...DEFAULT_ELIGIBILITY(), ...(b.eligibility || {}) };
  if ('stages' in b) { const l = (Array.isArray(b.stages) ? b.stages : []).map((x) => String(x).trim().slice(0, 60)).filter(Boolean); d.stages = [...new Set(l)].length ? [...new Set(l)] : FORGE_STAGES; }
  if ('questions' in b) d.questions = (Array.isArray(b.questions) ? b.questions : []).slice(0, 25).map((q) => ({ id: String(q.id || rid('q')).slice(0, 20), label: String(q.label || '').slice(0, 300), type: ['text', 'textarea', 'yesno', 'select', 'number', 'url'].includes(q.type) ? q.type : 'text', options: String(q.options || '').slice(0, 1000), required: !!q.required })).filter((q) => q.label);
  if ('showStatus' in b) d.showStatus = !!b.showStatus;
  if ('allowWithdraw' in b) d.allowWithdraw = !!b.allowWithdraw;
  if ('rounds' in b && b.rounds && typeof b.rounds === 'object') d.rounds = b.rounds; // {stage: {date, venue, note}}
  if ('roles' in b) d.roles = cleanRoles(b.roles);
  if ('roleMode' in b) d.roleMode = b.roleMode === 'multi' ? 'multi' : 'single';
  if ('maxRoles' in b) d.maxRoles = Math.max(0, Math.min(20, parseInt(b.maxRoles, 10) || 0));
  return d;
}

/* ---------- applications & offers ---------- */
export function newApp(drive, studentId, stage, source, actor, extra = {}) {
  const st = stage || (stageList(drive).includes('Applied') ? 'Applied' : stageList(drive)[0]);
  return { id: rid('a'), driveId: drive.id, studentId, stage: st, source, answers: {}, attendance: '', remarks: '', history: [{ stage: st, at: now(), by: actor }], created: now(), ...extra };
}
export function moveStage(app, stage, actor, note = '') {
  if (app.stage === stage && !note) return false;
  app.history = [...(app.history || []), { stage, at: now(), by: actor, ...(note ? { note: String(note).slice(0, 300) } : {}) }].slice(-60);
  app.stage = stage;
  return true;
}

// After applications change: create/remove auto offers, then recompute placement status.
// Light queries only (no full-record parsing) to stay inside the 10 ms CPU budget.
// apps: [{ studentId, driveId, stage }]. Returns the student ids touched.
export async function afterAppsChange(env, apps, drivesById, actor) {
  if (!apps.length) return [];
  const rows = await env.DB.prepare("SELECT id, student_id, drive_id, json_extract(data,'$.auto'), json_extract(data,'$.status') FROM offers").raw();
  const byPair = new Map();
  for (const [id, sid, did, auto, status] of rows) { const k = `${sid}|${did}`; if (!byPair.has(k)) byPair.set(k, []); byPair.get(k).push({ id, auto, status }); }
  const stmts = [];
  for (const app of apps) {
    const drive = drivesById.get(app.driveId); if (!drive) continue;
    const k = `${app.studentId}|${app.driveId}`;
    const existing = byPair.get(k) || [];
    if (reachedOffer(drive, app.stage)) {
      if (!existing.length) {
        const jr = roleById(drive, app.role);
        const o = { id: rid('o'), studentId: app.studentId, driveId: drive.id, companyId: drive.companyId || '', company: drive.companyName || '', role: jr?.name || drive.role || drive.title || '', ctc: jr?.ctc || drive.ctc || '', type: drive.type || 'Full-time', status: 'Offered', offerDate: today(), joiningDate: '', letter: '', auto: true, created: now(), by: actor };
        stmts.push(putStmt(env, 'offers', o)); byPair.set(k, [{ id: o.id, auto: 1, status: 'Offered' }]);
      }
    } else {
      for (const o of existing) if (o.auto && o.status === 'Offered') stmts.push(env.DB.prepare('DELETE FROM offers WHERE id=?').bind(o.id));
    }
  }
  if (stmts.length) await batchRun(env, stmts);
  return syncPlacement(env, apps.map((a) => a.studentId));
}
export const afterAppChange = (env, app, drive, actor) => afterAppsChange(env, [app], new Map([[drive.id, drive]]), actor);

// Placement status is recomputed inside SQLite: Placed if any active offer, else Unplaced
// (manual Opted out / Higher studies / Debarred are left alone). No record parsing in the Worker.
export async function syncPlacement(env, studentIds) {
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const t = now();
  const want = "CASE WHEN EXISTS(SELECT 1 FROM offers o WHERE o.student_id=students.id AND json_extract(o.data,'$.status') IN ('Offered','Accepted','Joined')) THEN 'Placed' ELSE 'Unplaced' END";
  const stmts = chunk(ids, 90).map((c) => env.DB.prepare(`UPDATE students SET data=json_set(data,'$.placementStatus',${want},'$.statusManual',json('false'),'$.updated',?), updated=? WHERE id IN (${c.map(() => '?').join(',')}) AND NOT (coalesce(json_extract(data,'$.statusManual'),0)=1 AND json_extract(data,'$.placementStatus') IN ('Opted out','Higher studies','Debarred')) AND coalesce(json_extract(data,'$.placementStatus'),'') <> ${want}`).bind(t, t, ...c));
  await batchRun(env, stmts);
  return ids;
}

// JSON text of records by id, built by SQLite (cheap). table: students | apps | offers
export function rawSelect(table) {
  if (table === 'apps') return "json_set(json_remove(data,'$.snapshot'),'$.id',id,'$.driveId',drive_id,'$.studentId',student_id)";
  if (table === 'offers') return "json_set(data,'$.id',id,'$.studentId',student_id)";
  return "json_set(data,'$.id',id)";
}
export async function rawByIds(env, table, ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  if (!list.length) return '[]';
  const parts = [];
  for (const c of chunk(list, 90)) { const rows = await env.DB.prepare(`SELECT ${rawSelect(table)} FROM ${table} WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c).raw(); for (const r of rows) parts.push(r[0]); }
  return '[' + parts.join(',') + ']';
}
export async function getMany(env, table, ids) {
  const list = [...new Set((ids || []).filter(Boolean))]; const out = [];
  const cols = table === 'apps' ? 'id,drive_id,student_id,data' : 'id,data';
  for (const c of chunk(list, 90)) for (const r of (await env.DB.prepare(`SELECT ${cols} FROM ${table} WHERE id IN (${c.map(() => '?').join(',')})`).bind(...c).all()).results) out.push({ ...parse(r), id: r.id });
  return out;
}
// Lightweight student lookup index (no record parsing)
export async function studentIndex(env) {
  const rows = await env.DB.prepare("SELECT id, reg_no, email, json_extract(data,'$.mobile'), json_extract(data,'$.firstName'), json_extract(data,'$.lastName') FROM students").raw();
  const byReg = new Map(), byEmail = new Map(), byMob = new Map();
  for (const [id, reg, em, mob, fn, ln] of rows) { const o = { id, regNo: reg, email: em, mobile: mob, firstName: fn, lastName: ln }; if (reg) byReg.set(reg, o); if (em) byEmail.set(em, o); const m = String(mob || '').replace(/\D/g, '').slice(-10); if (m.length === 10) byMob.set(m, o); }
  return { byReg, byEmail, byMob, size: rows.length };
}

export const isClosedStage = isClosed;
export { COLLEGE_OWNED, FORGE_STAGES };
