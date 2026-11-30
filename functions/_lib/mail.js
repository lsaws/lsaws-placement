// Opportunity emails, sent from the Google account of the team member who publishes, through a small Apps Script
// web app that each team member sets up once under their own account. The portal never stores a mail password:
// only that person's web app URL and a random key (kv 'mail:<email>').
import { HttpError, json, now, readBody, audit } from './core.js';
import { put, getSettings } from './domain.js';
import { checkEligibility, describeEligibility } from '../../shared/eligibility.js';
import { isPast, fmtDeadline, fmtDateIST } from '../../shared/time.js';

const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okUrl = (u) => /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(u || '').trim());

const kk = (email) => 'mail:' + String(email || '').toLowerCase();
export async function getMail(env, email) {
  const r = await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(kk(email)).first();
  try { return r ? JSON.parse(r.v) : {}; } catch { return {}; }
}
async function setMail(env, email, m) {
  await env.DB.prepare('INSERT INTO kv(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,updated=excluded.updated').bind(kk(email), JSON.stringify(m), now()).run();
}
const publicMail = (m) => ({ key: m.key || '', url: m.url || '', connected: !!(m.url && m.connectedAt), connectedAt: m.connectedAt || '', sender: m.sender || '', lastSent: m.lastSent || null, quota: m.quota ?? null });

async function callScript(m, payload) {
  let r;
  try {
    r = await fetch(m.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: m.key, ...payload }), redirect: 'follow' });
  } catch (e) { throw new HttpError(502, 'Could not reach the Google script. Check the web app link in Settings → Email.'); }
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { throw new HttpError(502, 'The Google script did not answer properly. Open Settings → Email and check the set-up (deploy as “Web app”, access “Anyone”).'); }
  if (!j.ok) throw new HttpError(502, 'Google script: ' + (j.error || 'failed'));
  return j;
}

// GET/POST /api/mail — the signed-in team member's own email connection: status, make key, save link, send test
export async function mailRoute(env, request, me) {
  const m = await getMail(env, me.email);
  if (request.method === 'GET') return json(publicMail(m));
  if (!['admin', 'officer'].includes(me.role)) throw new HttpError(403, 'View-only accounts cannot send email');
  const b = await readBody(request);
  if (b.action === 'key') { m.key = token(); m.connectedAt = ''; await setMail(env, me.email, m); await audit(env, me.email, 'mail.key'); return json(publicMail(m)); }
  if (b.action === 'disconnect') { await setMail(env, me.email, { key: m.key }); await audit(env, me.email, 'mail.disconnect'); return json(publicMail({ key: m.key })); }
  if (b.action === 'connect') {
    const url = String(b.url || '').trim();
    if (!okUrl(url) && !(env.MAIL_ALLOW_LOCAL === '1' && /^http:\/\/127\.0\.0\.1:\d+\//.test(url))) throw new HttpError(400, 'Paste the web app link that ends with /exec (from Deploy → Manage deployments).');
    if (!m.key) throw new HttpError(400, 'Make a key first');
    const t = { ...m, url };
    const j = await callScript(t, { test: true, to: me.email, subject: `${(await getSettings(env)).portalName || 'Placement portal'}: email is connected`, html: `<p>This test confirms that the placement portal can send opportunity emails from this account.</p><p>Sent at ${esc(new Date().toISOString())} by ${esc(me.email)}.</p>` });
    Object.assign(m, { url, connectedAt: now(), sender: j.sender || '', quota: j.remaining ?? null });
    await setMail(env, me.email, m); await audit(env, me.email, 'mail.connect', j.sender || '');
    return json({ ...publicMail(m), test: `A test email was sent to ${me.email}.` });
  }
  throw new HttpError(400, 'Unknown action');
}

function eligibleEmails(students, offersBy, drive, appliedIds) {
  const out = [];
  for (const s of students) {
    if (appliedIds.has(s.id)) continue;
    if (!checkEligibility(s, drive.eligibility, { offers: offersBy.get(s.id) || 0, drive }).ok) continue;
    const e = String(s.email || '').trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) out.push(e);
  }
  return [...new Set(out)];
}

function body(drive, settings, origin, { reminder, formUrl }) {
  const pay = drive.ctcText || (drive.ctc ? `${drive.ctc} LPA` : '') || (drive.stipend ? `Stipend ${drive.stipend}` : '');
  const roles = (drive.roles || []).filter((r) => r.name);
  const link = `${origin}/student/opportunities/${drive.id}`;
  const facts = [['Company', drive.companyName], ['Role', drive.role || drive.title], ['Type', drive.type], ['Location', [drive.location, drive.workMode].filter(Boolean).join(' · ')], ['Pay', pay], ['Apply by', drive.deadline ? fmtDeadline(drive.deadline) + ' (IST)' : ''], ['Drive date', drive.driveDate ? fmtDateIST(drive.driveDate) : '']].filter(([, v]) => v);
  const brand = settings.accent || '#1F4E79';
  const overview = String(drive.jd?.overview || drive.description || '').split('\n').filter(Boolean).slice(0, 4).map((l) => esc(l.replace(/\*\*/g, ''))).join('<br>');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#18181b;max-width:600px">
<p style="margin:0 0 4px;color:#71717a;font-size:12px">${esc(settings.shortName)} ${esc(settings.unit)}</p>
<h2 style="margin:0 0 6px;font-size:20px">${reminder ? 'Reminder: ' : ''}${esc(drive.companyName)} is hiring</h2>
<p style="margin:0 0 14px">${reminder ? 'You are eligible for this opportunity and have not applied yet.' : 'A new opportunity is open and <b>you are eligible to apply</b>.'}</p>
<table style="border-collapse:collapse;margin:0 0 14px">${facts.map(([k, v]) => `<tr><td style="padding:3px 14px 3px 0;color:#71717a">${esc(k)}</td><td style="padding:3px 0"><b>${esc(v)}</b></td></tr>`).join('')}</table>
${roles.length ? `<p style="margin:0 0 4px"><b>Roles</b>${drive.roleMode === 'multi' && roles.length > 1 ? ' (you can apply for more than one, in order of preference)' : ' (choose one)'}</p><ul style="margin:0 0 14px;padding-left:18px">${roles.map((r) => `<li>${esc(r.name)}${r.ctc ? ` – ${esc(r.ctc)} LPA` : ''}${r.note ? `<br><span style="color:#71717a;font-size:12px">${esc(r.note)}</span>` : ''}</li>`).join('')}</ul>` : ''}
${overview ? `<p style="margin:0 0 14px;color:#3f3f46">${overview}</p>` : ''}
<p style="margin:0 0 6px"><b>Who can apply:</b> ${esc(describeEligibility(drive.eligibility).join('; '))}</p>
<p style="margin:18px 0"><a href="${esc(link)}" style="background:${esc(brand)};color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;display:inline-block">View and apply on the placement portal</a></p>
${formUrl ? `<p style="margin:0 0 14px">Or apply through the Google Form: <a href="${esc(formUrl)}">${esc(formUrl)}</a></p>` : ''}
<p style="margin:18px 0 0;color:#71717a;font-size:12px">You are receiving this because your placement profile meets the eligibility for this opportunity. Sign in with your college email. Questions? Reply to this email.<br>${esc(settings.orgName || '')}${settings.address ? ' · ' + esc(settings.address) : ''}</p></div>`;
  const subject = `${reminder ? 'Reminder: ' : 'New opportunity: '}${drive.companyName}${drive.role ? ' – ' + drive.role : ''}${drive.deadline ? ` | apply by ${fmtDeadline(drive.deadline, { short: true })}` : ''}`;
  return { subject, html, link };
}

// POST /api/drives/:id/notify  { students: true, team: true, reminder: false }
export async function notifyDrive(env, request, drive, me, origin) {
  const b = await readBody(request);
  const m = await getMail(env, me.email);
  if (!m.url || !m.connectedAt) throw new HttpError(400, 'Your email is not connected yet. Set it up once in Settings & data → My email.');
  if (!['Open'].includes(drive.status)) throw new HttpError(400, 'Publish the opportunity (status Open) before emailing students.');
  if (drive.deadline && isPast(drive.deadline)) throw new HttpError(400, 'The deadline has passed.');
  const settings = await getSettings(env);
  const [studentsR, offersR, appsR, teamR] = await Promise.all([
    // only the fields the eligibility check needs (keeps the Worker's CPU low)
    env.DB.prepare("SELECT json_object('id',id,'email',json_extract(data,'$.email'),'regNo',json_extract(data,'$.regNo'),'course',json_extract(data,'$.course'),'spec1',json_extract(data,'$.spec1'),'spec2',json_extract(data,'$.spec2'),'batch',json_extract(data,'$.batch'),'gender',json_extract(data,'$.gender'),'tenthPct',json_extract(data,'$.tenthPct'),'twelfthPct',json_extract(data,'$.twelfthPct'),'ugPct',json_extract(data,'$.ugPct'),'pgPct',json_extract(data,'$.pgPct'),'backlogs',json_extract(data,'$.backlogs'),'ugCourse',json_extract(data,'$.ugCourse'),'placementStatus',json_extract(data,'$.placementStatus'),'resumeUrl',json_extract(data,'$.resumeUrl')) AS data FROM students").all(),
    env.DB.prepare("SELECT student_id, COUNT(*) FROM offers WHERE json_extract(data,'$.status') IN ('Offered','Accepted','Joined') GROUP BY student_id").raw(),
    env.DB.prepare("SELECT student_id FROM apps WHERE drive_id=? AND json_extract(data,'$.stage')!='Withdrawn'").bind(drive.id).raw(),
    env.DB.prepare("SELECT email FROM users WHERE role IN ('admin','officer','viewer') AND status='active' AND email!=?").bind(me.email).raw(),
  ]);
  const students = studentsR.results.map((r) => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
  const offersBy = new Map(offersR.map(([sid, n]) => [sid, n]));
  const applied = new Set(appsR.map(([sid]) => sid));
  const to = b.students === false ? [] : eligibleEmails(students, offersBy, drive, applied);
  const team = b.team === false || b.reminder ? [] : teamR.map(([e]) => e).filter(Boolean);
  if (!to.length && !team.length) throw new HttpError(400, b.reminder ? 'Every eligible student has already applied.' : 'Nobody to email: no eligible students with an email address.');
  const formUrl = drive.form?.enabled !== false && drive.form?.formUrl ? drive.form.formUrl : '';
  const mail = body(drive, settings, origin, { reminder: !!b.reminder, formUrl });
  const teamHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px"><p><b>${esc(drive.companyName)} – ${esc(drive.role || drive.title)}</b> is published on the placement portal by ${esc(me.email)}.</p><p>${to.length} eligible students were emailed${drive.deadline ? `; applications close on ${esc(fmtDeadline(drive.deadline))} IST` : ''}.</p><p><a href="${esc(origin)}/staff/opportunities/${esc(drive.id)}">Open the opportunity</a></p></div>`;
  const j = await callScript(m, {
    senderName: `${settings.shortName} ${settings.unit}`,
    batches: [
      to.length ? { bcc: to, subject: mail.subject, html: mail.html } : null,
      team.length ? { to: team, subject: `Published: ${drive.companyName} – ${drive.role || drive.title}`, html: teamHtml } : null,
    ].filter(Boolean),
  });
  const rec = { at: now(), by: me.email, students: j.sentStudents ?? to.length, team: team.length, waiting: j.unsent?.length || 0, reminder: !!b.reminder };
  const d = { ...drive, notify: [...(drive.notify || []).slice(-9), rec], mailWaiting: j.unsent || [] };
  await put(env, 'drives', d);
  m.lastSent = { at: rec.at, drive: `${drive.companyName} ${drive.role}`, n: rec.students }; m.quota = j.remaining ?? m.quota; await setMail(env, me.email, m);
  await audit(env, me.email, b.reminder ? 'mail.reminder' : 'mail.publish', `${drive.companyName} ${drive.role}`, `${rec.students} students, ${rec.team} team${rec.waiting ? `, ${rec.waiting} waiting (daily limit)` : ''}`);
  return json({ drive: d, sent: rec, message: rec.waiting ? `Sent to ${rec.students} students. Google's daily limit was reached: ${rec.waiting} more will need “Send the rest” tomorrow.` : `Emailed ${rec.students} eligible students${rec.team ? ` and ${rec.team} team members` : ''}.` });
}

// POST /api/drives/:id/notify-rest — send the addresses that hit the daily limit last time
export async function notifyRest(env, drive, me, origin) {
  const m = await getMail(env, me.email);
  if (!m.url || !m.connectedAt) throw new HttpError(400, 'Your email is not connected yet. Set it up once in Settings & data → My email.');
  if (!drive.mailWaiting?.length) return json({ drive, message: 'Nothing waiting.' });
  const settings = await getSettings(env);
  const mail = body(drive, settings, origin, { reminder: false, formUrl: drive.form?.formUrl || '' });
  const j = await callScript(m, { senderName: `${settings.shortName} ${settings.unit}`, batches: [{ bcc: drive.mailWaiting, subject: mail.subject, html: mail.html }] });
  const d = { ...drive, notify: [...(drive.notify || []).slice(-9), { at: now(), by: me.email, students: j.sentStudents ?? 0, team: 0, waiting: j.unsent?.length || 0, rest: true }], mailWaiting: j.unsent || [] };
  await put(env, 'drives', d);
  await audit(env, me.email, 'mail.rest', `${drive.companyName} ${drive.role}`, `${j.sentStudents} sent`);
  return json({ drive: d, message: `Sent ${j.sentStudents} more${j.unsent?.length ? `; ${j.unsent.length} still waiting` : ''}.` });
}
