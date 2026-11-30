// A student's resume library (several versions, e.g. Finance and Marketing), and the resume used for each application.
// student.resumes = [{ id, label, url }]; student.resumeUrl stays the main one (profile field).
// app.resumeUrl / app.resumeLabel = what was sent with that application.
export const cleanUrl = (u) => { const v = String(u ?? '').trim().slice(0, 600); return /^https:\/\/\S+$/i.test(v) ? v : ''; };
export function cleanResumes(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 6).map((r, i) => ({
    id: /^[A-Za-z0-9_-]{1,20}$/.test(String(r?.id || '')) ? String(r.id) : 'cv' + Date.now().toString(36) + i,
    label: String(r?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || `Resume ${i + 1}`,
    url: cleanUrl(r?.url),
  })).filter((r) => r.url && !seen.has(r.url) && seen.add(r.url));
}
// Every resume a student can pick from: the profile one first, then the library.
export function resumeChoices(s) {
  const out = [];
  if (cleanUrl(s?.resumeUrl)) out.push({ id: 'main', label: 'Main resume (profile)', url: s.resumeUrl });
  for (const r of s?.resumes || []) if (r.url && r.url !== s?.resumeUrl) out.push(r);
  return out;
}
