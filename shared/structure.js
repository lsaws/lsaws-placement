// Academic structure: Batch → Programme → Departments / sections + Specialisations.
// Stored in settings.structure; drives every batch/programme/department/specialisation choice in the app.
const rid = () => Math.random().toString(36).slice(2, 9);

// Suggested specialisations per programme (shown as suggestions; each college edits its own lists).
export const DEFAULT_SPECS = {
  MBA: ['Marketing', 'Finance', 'Human Resources', 'Business Analytics', 'SCM / Operations', 'International Business', 'Health Care Management'],
  PGDM: ['Marketing', 'Finance', 'Human Resources', 'Business Analytics', 'SCM / Operations'],
  MCA: ['Software Development', 'Data Science', 'AI & ML', 'Cloud & Networking'],
  'M.Com': ['Accounting & Taxation', 'Finance', 'Banking'],
  'M.Tech': ['Computer Science', 'VLSI', 'Structural', 'Data Science'],
  'M.Sc': ['Computer Science', 'Data Science', 'Mathematics', 'Physics', 'Chemistry'],
  BBA: ['Marketing', 'Finance', 'Human Resources', 'Business Analytics', 'Aviation', 'Logistics'],
  'B.Com': ['General', 'Accounting & Taxation', 'Banking & Finance', 'Professional (CA/CMA)'],
  BCA: ['General', 'Data Science', 'Cloud Computing', 'Cyber Security'],
  'B.Tech': ['Computer Science', 'Information Science', 'Electronics & Communication', 'Electrical', 'Mechanical', 'Civil', 'AI & ML'],
  'B.E.': ['Computer Science', 'Information Science', 'Electronics & Communication', 'Electrical', 'Mechanical', 'Civil', 'AI & ML'],
  'B.Sc': ['Computer Science', 'Physics', 'Chemistry', 'Mathematics', 'Biotechnology'],
  BA: ['Economics', 'Journalism', 'Psychology', 'English'],
};

// Starting structure for a new college: the current batch with the programmes named in PROGRAMMES.
export function starterStructure(batch, programmes = []) {
  if (!batch) return { batches: [] };
  const slug = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { batches: [{ id: 'b-' + slug(batch), name: batch, status: 'Placement season', programmes: programmes.map((p) => ({ id: 'p-' + slug(p), name: p, departments: [p], specialisations: DEFAULT_SPECS[p] || [] })) }] };
}
export const DEFAULT_STRUCTURE = () => ({ batches: [] });

export const BATCH_STATUS = ['Upcoming', 'In training', 'Placement season', 'Alumni'];

const uniq = (a) => [...new Set(a.filter(Boolean))];
export const batchNames = (st) => (st?.batches || []).map((b) => b.name);
export function programmesOf(st, batch) {
  const bs = (st?.batches || []).filter((b) => !batch || b.name === batch);
  return uniq(bs.flatMap((b) => b.programmes.map((p) => p.name)));
}
function progs(st, batch, course) {
  return (st?.batches || []).filter((b) => !batch || b.name === batch).flatMap((b) => b.programmes).filter((p) => !course || p.name === course);
}
export const departmentsOf = (st, batch, course) => uniq(progs(st, batch, course).flatMap((p) => p.departments || []));
export const specialisationsOf = (st, batch, course) => uniq(progs(st, batch, course).flatMap((p) => p.specialisations || []));
export const allProgrammes = (st) => programmesOf(st);
export const allSpecialisations = (st) => specialisationsOf(st);

// Options for the cascading identity fields of one student.
export function optionsFor(st, key, s) {
  switch (key) {
    case 'batch': return batchNames(st);
    case 'course': return programmesOf(st, s.batch);
    case 'department': return departmentsOf(st, s.batch, s.course);
    case 'spec1': case 'spec2': return specialisationsOf(st, s.batch, s.course);
    default: return null;
  }
}

// Build (or extend) a structure from the students already on record.
export function autoStructure(students, base = { batches: [] }) {
  const out = JSON.parse(JSON.stringify(base || { batches: [] }));
  for (const s of students) {
    const bn = s.batch || 'No batch';
    let b = out.batches.find((x) => x.name === bn);
    if (!b) { b = { id: 'b' + rid(), name: bn, status: 'Placement season', programmes: [] }; out.batches.push(b); }
    if (!s.course) continue;
    let p = b.programmes.find((x) => x.name === s.course);
    if (!p) { p = { id: 'p' + rid(), name: s.course, departments: [], specialisations: [] }; b.programmes.push(p); }
    if (s.department && !p.departments.includes(s.department)) p.departments.push(s.department);
    for (const sp of [s.spec1, s.spec2]) if (sp && !p.specialisations.includes(sp)) p.specialisations.push(sp);
  }
  out.batches.sort((a, b) => String(b.name).localeCompare(String(a.name)));
  return out;
}

export function cleanStructure(st) {
  const s = (v, n = 60) => String(v ?? '').trim().slice(0, n);
  const list = (a) => uniq((Array.isArray(a) ? a : String(a || '').split(',')).map((x) => s(x))).slice(0, 60);
  return {
    batches: (st?.batches || []).slice(0, 30).map((b) => ({
      id: s(b.id, 20) || 'b' + rid(), name: s(b.name, 20), status: BATCH_STATUS.includes(b.status) ? b.status : 'Placement season',
      startDate: s(b.startDate, 10), endDate: s(b.endDate, 10),
      programmes: (b.programmes || []).slice(0, 20).map((p) => ({ id: s(p.id, 20) || 'p' + rid(), name: s(p.name, 40), departments: list(p.departments), specialisations: list(p.specialisations), intake: s(p.intake, 6) })).filter((p) => p.name),
    })).filter((b) => b.name),
  };
}
