// Google Form intake: a small Apps Script in each form posts every response here.
// Responses land on the opportunity they belong to (or in that opportunity's form inbox if no student matches).
import { HttpError, json, now, today, rid, parse, audit, batchRun, timingEq, readBody, rawJson } from './core.js';
import { get, put, cleanProfile, newStudent, studentIndex, rawByIds, assertUnique, newApp, moveStage, getSettings } from './domain.js';
import { mapHeaders, normReg, normEmail, last10, splitName, titleCase, COLLEGE_OWNED } from '../../shared/fields.js';
import { getMail, callScript } from './mail.js';
import { checkEligibility } from '../../shared/eligibility.js';
import { hasRoles, matchRoles, ROLE_QUESTION } from '../../shared/roles.js';
import { isPast } from '../../shared/time.js';
import { importFormItems, formSig } from '../../shared/formspec.js';

// Find the role answer: of the questions whose title mentions a role, the one whose answer matches the opportunity's roles best.
export function formRoles(drive, answers) {
  if (!hasRoles(drive)) return { ids: [], text: '' };
  let best = null;
  for (const [q, a] of Object.entries(answers || {})) {
    if (!ROLE_QUESTION.test(q) || !a) continue;
    const m = matchRoles(drive, a);
    if (!best || m.ids.length > best.ids.length) best = { ...m, text: a };
  }
  return best ? { ids: best.ids, text: best.ids.length ? '' : best.text } : { ids: [], text: '' };
}
import { stageList } from '../../shared/stages.js';

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
async function sha(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))); return Array.from(new Uint8Array(h).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join(''); }

// Turn the form's question/answer list into { profile, identity, answers }.
export function readAnswers(list, respondentEmail) {
  const answers = {}; const titles = [];
  for (const x of Array.isArray(list) ? list.slice(0, 200) : []) {
    const q = String(x?.q ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!q) continue;
    let a = x?.a; if (Array.isArray(a)) a = a.join(', ');
    a = String(a ?? '').trim().slice(0, 3000);
    let key = q, n = 2; while (key in answers) key = `${q} (${n++})`;
    answers[key] = a; titles.push(key);
  }
  const { map } = mapHeaders(titles);
  const profile = {}; let name = '';
  for (const t of titles) {
    const k = map[t]; if (!k || answers[t] === '') continue;
    if (k === '__name') { name = titleCase(answers[t]); Object.assign(profile, splitName(name)); } else profile[k] = answers[t];
  }
  const email = normEmail(respondentEmail) || normEmail(profile.email);
  if (email) profile.email = email;
  if (profile.regNo) profile.regNo = normReg(profile.regNo);
  if (profile.mobile) profile.mobile = last10(profile.mobile) || profile.mobile;
  return { answers, profile, name: name || [profile.firstName, profile.lastName].filter(Boolean).join(' '), regNo: normReg(profile.regNo), email, mobile: last10(profile.mobile) };
}

async function activeOffers(env, sid) {
  const r = await env.DB.prepare("SELECT COUNT(*) FROM offers WHERE student_id=? AND json_extract(data,'$.status') IN ('Offered','Accepted','Joined')").bind(sid).raw();
  return r[0][0];
}

// Fill only the EMPTY fields of the student's profile from the form (never overwrites what the college has).
const NO_FILL = new Set([...COLLEGE_OWNED, 'firstName', 'lastName', 'resumeUrl']);
export function fillBlanks(s, profile) {
  const p = cleanProfile(profile || {});
  const filled = [];
  for (const [k, v] of Object.entries(p)) {
    if (NO_FILL.has(k) || v === '' || v == null) continue;
    if (s[k] === '' || s[k] == null) { s[k] = v; filled.push(k); }
  }
  return filled;
}

// Create or update the application for one student from one form response.
async function applyFromForm(env, drive, studentId, r, actor, extraFlags = {}) {
  const ex = await env.DB.prepare('SELECT id,drive_id,student_id,data FROM apps WHERE drive_id=? AND student_id=?').bind(drive.id, studentId).first();
  const flags = { late: !!r.late, ...extraFlags };
  const rt = (r.roles || {}).text; if (rt) flags.roleText = String(rt).slice(0, 200);
  let a, status;
  const rr = r.roles || { ids: [], text: '' };
  const cv = /^https:\/\/\S+$/i.test(String(r.profile?.resumeUrl || '').trim()) ? String(r.profile.resumeUrl).trim().slice(0, 600) : '';
  if (ex) {
    a = { ...parse(ex), id: ex.id };
    a.answers = { ...(a.answers || {}), ...r.answers };
    if (a.stage === 'Withdrawn') moveStage(a, stageList(drive).includes('Applied') ? 'Applied' : stageList(drive)[0], actor, 're-applied via Google Form');
    a.form = { responseId: r.responseId, at: r.at, ...flags };
    if (rr.ids.length) { a.roles = rr.ids; if (!rr.ids.includes(a.role)) a.role = rr.ids[0]; }
    if (cv) { a.resumeUrl = cv; a.resumeLabel = 'From Google Form'; }
    a.updated = now(); status = 'updated';
  } else {
    a = newApp(drive, studentId, undefined, 'form', actor, { answers: r.answers, form: { responseId: r.responseId, at: r.at, ...flags } });
    if (r.at) { a.created = r.at; a.history[0].at = r.at; }
    if (rr.ids.length) { a.roles = rr.ids; a.role = rr.ids[0]; }
    if (cv) { a.resumeUrl = cv; a.resumeLabel = 'From Google Form'; }
    status = 'added';
  }
  await put(env, 'apps', a);
  return { app: a, status };
}

// POST /api/hooks/form/:driveId  (no sign-in; authenticated by the opportunity's form key)
export async function formHook(env, request, driveId) {
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!ID_RE.test(driveId || '')) throw new HttpError(404, 'Unknown opportunity');
  const text = await request.text();
  if (text.length > 200000) throw new HttpError(413, 'Response too large');
  let b; try { b = JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'Invalid JSON'); }
  const drive = await get(env, 'drives', driveId);
  const key = String(b.key || request.headers.get('x-form-key') || '');
  if (!drive || !drive.form?.token || !timingEq(key, drive.form.token)) throw new HttpError(403, 'This form is not connected to the portal (wrong or old key). Copy the script again from the opportunity’s Google Form tab.');
  if (drive.form.enabled === false) throw new HttpError(403, 'The placement cell has switched off this form’s connection.');
  const t = now();
  const meta = (o) => env.DB.prepare(`UPDATE drives SET data=json_set(data,${Object.keys(o).map((k) => `'$.form.${k}', ?`).join(',')}), updated=? WHERE id=?`).bind(...Object.values(o), t, drive.id);

  if (b.test) {
    const link = (u) => (/^https:\/\/docs\.google\.com\//.test(String(u || '')) || /^https:\/\/forms\.gle\//.test(String(u || '')) ? String(u).slice(0, 400) : '');
    await meta({ connectedAt: t, formTitle: String(b.formTitle || '').slice(0, 200), formUrl: link(b.formUrl), editUrl: link(b.editUrl), formId: String(b.formId || '').replace(/[^\w-]/g, '').slice(0, 120), existing: Math.max(0, Math.min(1e6, parseInt(b.existing, 10) || 0)) }).run();
    // the form's own questions become questions of this opportunity (once), so portal applicants answer them too
    const fresh = await get(env, 'drives', drive.id);
    const add = Array.isArray(b.items) ? importFormItems(fresh, b.items) : [];
    const nd = { ...fresh, questions: [...(fresh.questions || []), ...add] };
    nd.form = { ...(fresh.form || {}), imported: add.length ? add.map((q) => q.label).slice(0, 30) : (fresh.form?.imported || []), syncedSig: formSig(nd), syncedAt: t };
    await put(env, 'drives', nd);
    await audit(env, 'google-form', 'form.connected', `${drive.companyName} ${drive.role}`, add.length ? `${add.length} questions added from the form` : '');
    return json({ ok: true, status: 'connected', opportunity: `${drive.companyName} — ${drive.role}` });
  }

  const r = readAnswers(b.answers, b.respondentEmail);
  r.responseId = String(b.responseId || '').slice(0, 200) || 'r' + rid();
  r.at = /^\d{4}-\d{2}-\d{2}T/.test(String(b.timestamp || '')) ? String(b.timestamp) : t;
  r.late = drive.status !== 'Open' || (!!drive.deadline && isPast(drive.deadline, Date.parse(r.at) || Date.now()));
  r.roles = formRoles(drive, r.answers);
  const actor = 'Google Form';

  const idx = await studentIndex(env);
  const hit = (r.regNo && idx.byReg.get(r.regNo)) || (r.email && idx.byEmail.get(r.email)) || (r.mobile.length === 10 && idx.byMob.get(r.mobile));
  const inboxId = 'i' + (await sha(drive.id + '|' + r.responseId));
  const toInbox = async (status, extra = {}) => {
    const rec = { id: inboxId, driveId: drive.id, status, responseId: r.responseId, at: r.at, receivedAt: t, name: r.name, regNo: r.regNo, email: r.email, mobile: r.mobile, profile: r.profile, answers: r.answers, late: r.late, ...extra };
    await env.DB.prepare('INSERT INTO intake(id,drive_id,data,updated) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').bind(rec.id, drive.id, JSON.stringify(rec), t).run();
    await batchRun(env, [meta({ lastAt: t })]);
    await audit(env, actor, 'form.inbox', `${drive.companyName} ${drive.role}`, `${status}: ${r.regNo || r.email || r.name}`);
    return json({ ok: true, status: 'inbox', reason: status });
  };
  if (!hit) return toInbox('Unmatched');

  const s = await get(env, 'students', hit.id);
  const filled = fillBlanks(s, r.profile);
  if (filled.length) { s.updated = t; await put(env, 'students', s); }
  const el = checkEligibility(s, drive.eligibility, { offers: await activeOffers(env, s.id), drive });
  if (!el.ok && drive.form.ineligible === 'inbox') return toInbox('Not eligible', { studentId: s.id, reasons: el.reasons });
  const { status } = await applyFromForm(env, drive, s.id, r, actor, el.ok ? {} : { ineligible: el.reasons });
  // clear any earlier inbox item for the same response
  await batchRun(env, [env.DB.prepare('DELETE FROM intake WHERE id=?').bind(inboxId), meta({ lastAt: t }), env.DB.prepare("UPDATE drives SET data=json_set(data,'$.form.count',coalesce(json_extract(data,'$.form.count'),0)+?) WHERE id=?").bind(status === 'added' ? 1 : 0, drive.id)]);
  await audit(env, actor, 'form.apply', `${drive.companyName} ${drive.role}`, `${status}: ${s.regNo}${el.ok ? '' : ' (not eligible)'}${r.late ? ' (late)' : ''}${filled.length ? ` · filled ${filled.join(', ')}` : ''}`);
  return json({ ok: true, status });
}

// POST /api/drives/:id/form  { action: 'enable' | 'disable' | 'regenerate', ineligible?: 'accept' | 'inbox' }
export async function driveForm(env, request, drive, me) {
  const b = await readBody(request);
  const f = { ...(drive.form || {}) };
  if (b.action === 'enable') { if (!f.token) f.token = token(); f.enabled = true; f.createdAt = f.createdAt || now(); }
  else if (b.action === 'disable') f.enabled = false;
  else if (b.action === 'regenerate') {
    f.token = token(); f.enabled = true; f.connectedAt = '';
    if (f.createdVia === 'account' && f.formId) {
      if (f.createdBy !== me.email) throw new HttpError(400, `This form was made from ${f.createdBy}'s Google account. Ask them to make the new key, or create a new form.`);
      const m = await getMail(env, me.email);
      await callScript(m, { action: 'rekey', formId: f.formId, hookKey: f.token });
      f.connectedAt = now();
    }
  }
  if (['accept', 'inbox'].includes(b.ineligible)) f.ineligible = b.ineligible;
  f.ineligible = f.ineligible || 'accept';
  const d = { ...drive, form: f, updated: now() };
  await put(env, 'drives', d);
  await audit(env, me.email, 'form.' + (b.action || 'settings'), `${drive.companyName} ${drive.role}`);
  return json({ drive: d });
}

// PATCH /api/intake/:id  { action: 'link', studentId } | { action: 'create' } | { action: 'accept' } | { action: 'discard' }
export async function intakeRoute(env, request, id, me) {
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'Not found');
  const row = await env.DB.prepare('SELECT id,drive_id,data FROM intake WHERE id=?').bind(id).first();
  if (!row) throw new HttpError(404, 'This form response was already handled');
  const rec = { ...parse(row), id };
  const b = await readBody(request);
  const drive = await get(env, 'drives', row.drive_id);
  if (!drive) throw new HttpError(404, 'Opportunity not found');
  if (b.action === 'discard') {
    await env.DB.prepare('DELETE FROM intake WHERE id=?').bind(id).run();
    await audit(env, me.email, 'form.discard', `${drive.companyName} ${drive.role}`, rec.regNo || rec.email || rec.name);
    return json({ removed: id });
  }
  let sid = b.action === 'accept' ? rec.studentId : b.studentId;
  let created = null;
  if (b.action === 'create') {
    const p = cleanProfile(rec.profile || {});
    if (!normReg(p.regNo)) throw new HttpError(400, 'This response has no register number. Link it to an existing student instead.');
    const settings = await getSettings(env);
    created = newStudent(p, `Google Form: ${drive.companyName}`); created.batch = created.batch || settings.currentBatch;
    await assertUnique(env, created);
    await put(env, 'students', created);
    sid = created.id;
  }
  if (!sid || !ID_RE.test(sid)) throw new HttpError(400, 'Choose a student');
  const s = created || (await get(env, 'students', sid));
  if (!s) throw new HttpError(404, 'Student not found');
  if (!created && fillBlanks(s, rec.profile).length) { s.updated = now(); await put(env, 'students', s); }
  const el = checkEligibility(s, drive.eligibility, { offers: await activeOffers(env, s.id), drive });
  const { app } = await applyFromForm(env, drive, s.id, { answers: rec.answers || {}, profile: rec.profile || {}, responseId: rec.responseId, at: rec.at, late: rec.late, roles: formRoles(drive, rec.answers) }, me.email, el.ok ? {} : { ineligible: el.reasons });
  await batchRun(env, [env.DB.prepare('DELETE FROM intake WHERE id=?').bind(id), env.DB.prepare("UPDATE drives SET data=json_set(data,'$.form.count',coalesce(json_extract(data,'$.form.count'),0)+1) WHERE id=?").bind(drive.id)]);
  await audit(env, me.email, 'form.' + b.action, `${drive.companyName} ${drive.role}`, s.regNo);
  const { snapshot, ...out } = app;
  return rawJson({ removed: id, app: out }, { students: await rawByIds(env, 'students', [s.id]) });
}
