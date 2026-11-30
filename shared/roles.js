// Several roles inside one opportunity (same company hiring for Sales, HR, Finance… in one drive).
// drive.roles = [{ id, name, ctc, openings, note }]
// drive.roleMode = 'single' (student picks one) | 'multi' (student picks several, in order of preference)
// drive.maxRoles = how many a student may pick in 'multi' mode (0 = all)
// app.roles = role ids the student chose, in preference order; app.role = the role the team is considering them for (defaults to the first choice)

const rid = () => 'r' + Math.random().toString(36).slice(2, 9);
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function cleanRoles(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 20).map((r) => ({
    id: /^[A-Za-z0-9_-]{1,20}$/.test(String(r?.id || '')) ? String(r.id) : rid(),
    name: String(r?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
    ctc: String(r?.ctc ?? '').trim().slice(0, 40),
    openings: String(r?.openings ?? '').trim().slice(0, 10),
    note: String(r?.note ?? '').trim().slice(0, 300),
  })).filter((r) => r.name && !seen.has(norm(r.name)) && seen.add(norm(r.name)));
}

export const hasRoles = (d) => Array.isArray(d?.roles) && d.roles.length > 0;
export const roleMode = (d) => (d?.roleMode === 'multi' ? 'multi' : 'single');
export const maxRoles = (d) => (roleMode(d) === 'single' ? 1 : Math.max(0, +d?.maxRoles || 0) || (d?.roles?.length || 1));
export const roleById = (d, id) => (d?.roles || []).find((r) => r.id === id) || null;
export const roleName = (d, id) => roleById(d, id)?.name || '';

// Keep only valid, distinct role ids, capped to what the opportunity allows.
export function validRoles(d, ids) {
  const ok = new Set((d?.roles || []).map((r) => r.id));
  const out = [];
  for (const x of Array.isArray(ids) ? ids : [ids]) if (ok.has(x) && !out.includes(x)) out.push(x);
  return out.slice(0, maxRoles(d));
}

// Turn free text from a form ("Sales, HR" / "Business Development Associate") into role ids, in the order written.
export function matchRoles(d, text) {
  const roles = d?.roles || [];
  if (!roles.length) return { ids: [], unmatched: [] };
  const parts = String(text ?? '').split(/[,;\n|]+/).map((x) => x.trim()).filter(Boolean);
  const ids = [], unmatched = [];
  for (const p of parts) {
    const n = norm(p);
    const hit = roles.find((r) => norm(r.name) === n) || roles.find((r) => n && (norm(r.name).includes(n) || n.includes(norm(r.name))));
    if (hit) { if (!ids.includes(hit.id)) ids.push(hit.id); } else unmatched.push(p);
  }
  return { ids: ids.slice(0, maxRoles(d)), unmatched };
}

// Which form question carries the role choice: a title containing "role" / "position" / "preference".
export const ROLE_QUESTION = /\b(role|roles|position|positions|profile applying|applying for|preference)\b/i;
