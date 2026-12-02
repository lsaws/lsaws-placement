// Optional AI reading of job descriptions through Cloudflare Workers AI (binding "AI" on the Pages project).
// Free plan: about 10,000 "neurons" a day; one JD uses roughly 300–600. Without the binding the portal uses its
// built-in reader (shared/jdparse.js) only.
import { HttpError, json, readBody } from './core.js';
import { getSettings } from './domain.js';
import { programmesOf, specialisationsOf } from '../../shared/structure.js';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const S = { type: 'string' }; const N = { type: 'number' }; const A = { type: 'array', items: { type: 'string' } };
const SCHEMA = {
  type: 'object',
  properties: {
    companyName: S, role: S, type: { type: 'string', enum: ['Full-time', 'Internship', 'Internship + PPO', 'Contract', ''] }, location: S,
    workMode: { type: 'string', enum: ['On-site', 'Hybrid', 'Remote', ''] }, ctcLPA: N, payText: S, stipendPerMonth: N, bond: S,
    applyByDate: S, applyByTime: S, driveDate: S, openings: N, hrName: S, hrEmail: S, hrPhone: S, selectionProcess: A,
    about: S, overview: S, responsibilities: A, requirements: A, perks: A, skills: A, education: S, experience: S, timings: S, documents: A,
    eligibility: { type: 'object', properties: { programmes: A, specialisations: A, graduatingYears: A, min10: N, min12: N, minUG: N, minPG: N, maxBacklogs: N, genders: A } },
    roles: { type: 'array', items: { type: 'object', properties: { name: S, ctcLPA: S, payText: S, openings: N } } },
    notes: A,
  },
  required: ['companyName', 'role'],
};

export async function aiStatus(env) { return json({ ai: !!env.AI, model: env.AI ? MODEL : '' }); }

const bullets = (a) => (Array.isArray(a) ? a.map((x) => String(x || '').trim()).filter(Boolean).map((x) => (/^\*\*.*\*\*$/.test(x) ? x : `- ${x.replace(/^[-•*]\s*/, '')}`)).join('\n') : '');
const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const okTime = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : '');
const s = (v, n = 300) => String(v ?? '').trim().slice(0, n);
const pick = (list, wanted) => { const l = list.map((x) => x.toLowerCase()); return [...new Set((wanted || []).map((w) => { const t = String(w).toLowerCase(); const i = l.findIndex((x) => x === t || x.includes(t) || t.includes(x) || (t === 'hr' && x.includes('human'))); return i >= 0 ? list[i] : null; }).filter(Boolean))]; };

// POST /api/ai/jd { docs: [{ name, text }] } → { ai: true, result } in the same shape as parseDocs
export async function aiReadJD(env, request) {
  if (!env.AI) return json({ ai: false });
  const b = await readBody(request);
  const docs = (Array.isArray(b.docs) ? b.docs : []).slice(0, 8).map((d) => ({ name: s(d.name, 120), text: String(d.text || '').slice(0, 14000) }));
  let body = docs.map((d) => `=== ${d.name} ===\n${d.text}`).join('\n\n');
  if (body.length > 40000) body = body.slice(0, 40000);
  if (!body.trim()) throw new HttpError(400, 'Nothing to read');
  const st = await getSettings(env);
  const progs = programmesOf(st.structure); const specs = specialisationsOf(st.structure);
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const sys = `You extract campus-recruitment job openings for an Indian college placement cell (${st.orgName || 'the college'}; ignore its own staff, address and signatures). Today is ${today} (IST). Read the documents (company emails, JDs, salary notes) and return JSON only.
Rules: copy facts, never invent. Dates as YYYY-MM-DD, times as HH:mm 24h IST. ctcLPA = annual CTC in lakhs (for internships with a PPO, the PPO CTC). stipendPerMonth in rupees. payText = short human summary of pay. responsibilities/requirements/perks: short bullet strings; a role name can head a group as "**Role name**". about = 1–3 sentences about the company. overview = 2–4 sentences on the role. skills = up to 12 short skill names. eligibility.programmes from: ${progs.join(', ') || 'MBA, PGDM'}; specialisations from: ${specs.join(', ') || 'Finance, Marketing, Human Resources'}; graduatingYears like "2027". If several different job descriptions are given, list each in roles (name, ctcLPA like "2.6–3.6", payText) and set role to a short combined title. notes = anything the placement team must check (apply link mentioned, unclear dates).`;
  let out;
  try {
    out = await env.AI.run(MODEL, { messages: [{ role: 'system', content: sys }, { role: 'user', content: body }], response_format: { type: 'json_schema', json_schema: SCHEMA }, max_tokens: 2500, temperature: 0.1 });
  } catch (e) {
    return json({ ai: false, error: /neuron|limit|quota|429/i.test(String(e?.message || e)) ? 'The free AI allowance for today is used up; the built-in reader was used.' : 'The AI reader could not answer; the built-in reader was used.' });
  }
  let j = out?.response ?? out;
  if (typeof j === 'string') { const m = j.match(/\{[\s\S]*\}/); try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; } }
  if (!j || typeof j !== 'object') return json({ ai: false, error: 'The AI reader returned nothing usable; the built-in reader was used.' });
  const e = j.eligibility || {};
  const years = (e.graduatingYears || []).map((y) => String(y).match(/20\d\d/)?.[0]).filter(Boolean);
  const live = (st.structure?.batches || []).filter((x) => !/alumni/i.test(x.status || '')).map((x) => x.name);
  const time = okTime(j.applyByTime);
  const result = {
    fields: Object.fromEntries(Object.entries({
      companyName: s(j.companyName, 120), role: s(j.role, 120), type: ['Full-time', 'Internship', 'Internship + PPO'].includes(j.type) ? j.type : '', location: s(j.location, 120),
      workMode: ['On-site', 'Hybrid', 'Remote'].includes(j.workMode) ? j.workMode : '', ctc: +j.ctcLPA > 0 && +j.ctcLPA < 200 ? String(+(+j.ctcLPA).toFixed(2)) : '', ctcText: s(j.payText, 200),
      stipend: +j.stipendPerMonth > 0 ? String(Math.round(+j.stipendPerMonth)) : '', bond: s(j.bond, 160),
      deadline: okDate(j.applyByDate) ? (time ? `${j.applyByDate}T${time}` : j.applyByDate) : '', driveDate: okDate(j.driveDate), openings: +j.openings > 0 ? String(Math.round(+j.openings)) : '',
      hrName: s(j.hrName, 80), hrEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s(j.hrEmail)) ? s(j.hrEmail, 120) : '', hrPhone: s(j.hrPhone, 30).replace(/[^\d+ ]/g, ''), process: bullets(j.selectionProcess),
    }).filter(([, v]) => v)),
    jd: Object.fromEntries(Object.entries({ about: s(j.about, 1200), overview: s(j.overview, 1500), responsibilities: bullets(j.responsibilities).slice(0, 6000), requirements: bullets(j.requirements).slice(0, 4000), perks: bullets(j.perks).slice(0, 2000), timings: s(j.timings, 300), documents: bullets(j.documents).slice(0, 1500), education: s(j.education, 300), experience: s(j.experience, 300), skills: (j.skills || []).map((x) => s(x, 60)).filter(Boolean).slice(0, 14) }).filter(([, v]) => (Array.isArray(v) ? v.length : v))),
    eligibility: Object.fromEntries(Object.entries({
      courses: pick(progs, e.programmes), specs: pick(specs, e.specialisations), batches: years.length ? live.filter((n) => years.some((y) => n.endsWith(y.slice(2)) || n.endsWith(y))) : [],
      min10: +e.min10 > 0 ? +e.min10 : '', min12: +e.min12 > 0 ? +e.min12 : '', minUG: +e.minUG > 0 ? +e.minUG : '', minPG: +e.minPG > 0 ? +e.minPG : '', maxBacklogs: Number.isFinite(+e.maxBacklogs) && e.maxBacklogs !== undefined && e.maxBacklogs !== null && e.maxBacklogs !== '' ? +e.maxBacklogs : '',
      genders: (e.genders || []).filter((g) => ['Male', 'Female'].includes(g)),
    }).filter(([, v]) => (Array.isArray(v) ? v.length : v !== ''))),
    roles: (j.roles || []).filter((r) => r && r.name).slice(0, 12).map((r, i) => ({ id: `r${i + 1}${Math.random().toString(36).slice(2, 6)}`, name: s(r.name, 80), ctc: s(r.ctcLPA, 20), openings: +r.openings > 0 ? String(r.openings) : '', note: s(r.payText, 200) })),
    notes: (j.notes || []).map((x) => s(x, 300)).filter(Boolean).slice(0, 8),
  };
  return json({ ai: true, model: MODEL, result });
}
