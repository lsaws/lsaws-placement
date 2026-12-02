// Single source of truth for every student profile field.
// Drives: profile forms (staff + student), imports (header matching), exports, edit-permission policy.
// type: text | email | tel | number | pct | year | date | select | yesno | url | textarea
// sensitive: masked in tables, visible to admins/officers and the student only.

export const SECTIONS = [
  { key: 'identity', label: 'College & identity' },
  { key: 'personal', label: 'Personal & contact' },
  { key: 'school', label: 'Class X & XII' },
  { key: 'ug', label: 'Graduation & diploma' },
  { key: 'pg', label: 'Post-graduation' },
  { key: 'experience', label: 'Internship & experience' },
  { key: 'preferences', label: 'Career preferences' },
  { key: 'documents', label: 'Documents & links' },
  { key: 'kyc', label: 'KYC (private)' },
];

export const COURSES = ['MBA', 'PGDM', 'MCA', 'M.Com', 'M.Tech', 'M.Sc', 'BBA', 'B.Com', 'BCA', 'B.Tech', 'B.E.', 'B.Sc', 'BA'];
export const SPECIALIZATIONS = ['Marketing', 'Finance', 'Human Resources', 'Business Analytics', 'SCM / Operations', 'Operations & Systems', 'Health Care Management', 'International Business', 'Other'];
export const GENDERS = ['Male', 'Female', 'Other'];

export const FIELDS = [
  // identity (college-owned; students cannot edit these by default)
  { key: 'regNo', label: 'University register number', section: 'identity', type: 'text', required: true, match: [/university.*reg|register ?n|reg(istration)? ?no|enrol+ment ?no|^usn$|universityregisternumber/] },
  { key: 'collegeId', label: 'College ID number', section: 'identity', type: 'text', match: [/college ?id/] },
  { key: 'firstName', label: 'First name', section: 'identity', type: 'text', required: true, match: [/^first ?name/] },
  { key: 'lastName', label: 'Last name', section: 'identity', type: 'text', match: [/^last ?name|surname/] },
  { key: 'course', label: 'Programme', section: 'identity', type: 'select', options: COURSES, required: true, match: [/^pg course|^course name|^programme|^program$/] },
  { key: 'department', label: 'Department / section', section: 'identity', type: 'text', match: [/^department$/] },
  { key: 'batch', label: 'Batch', section: 'identity', type: 'text', match: [/^batch$/] },
  { key: 'spec1', label: 'Specialisation 1 (major)', section: 'identity', type: 'select', options: SPECIALIZATIONS, match: [/speciali[sz]ation.*(major|1)|specialization-1|^major$|pg specialization$/] },
  { key: 'spec2', label: 'Specialisation 2 (minor)', section: 'identity', type: 'select', options: SPECIALIZATIONS, match: [/speciali[sz]ation.*(minor|2)|specialization-2|^minor$/] },

  // personal
  { key: 'gender', label: 'Gender', section: 'personal', type: 'select', options: GENDERS, required: true, match: [/^gender/] },
  { key: 'dob', label: 'Date of birth', section: 'personal', type: 'date', required: true, match: [/date of birth|^dob$/] },
  { key: 'email', label: 'Email (login)', section: 'personal', type: 'email', required: true, match: [/^email address$|^e ?mail$|^mail id$|verified mail|^email$/] },
  { key: 'altEmail', label: 'Alternative email', section: 'personal', type: 'email', match: [/alternat.*email/] },
  { key: 'mobile', label: 'Mobile number', section: 'personal', type: 'tel', required: true, match: [/^contact number|^mobile( number)?$|^phone/] },
  { key: 'whatsapp', label: 'WhatsApp number', section: 'personal', type: 'tel', match: [/whatsapp/] },
  { key: 'fatherName', label: "Father's name", section: 'personal', type: 'text', match: [/father.?s name/] },
  { key: 'motherName', label: "Mother's name", section: 'personal', type: 'text', match: [/mother.?s name/] },
  { key: 'parentMobile', label: "Parent / guardian's number", section: 'personal', type: 'tel', match: [/parent|guardian/] },
  { key: 'city', label: 'Home city / town', section: 'personal', type: 'text', match: [/city.*permanent|^home city|native.*city|domicile city|^hometown/] },
  { key: 'state', label: 'Home state', section: 'personal', type: 'text', match: [/state.*permanent|^home state|native.*state|domicile state/] },
  { key: 'currentLocation', label: 'Current address / location', section: 'personal', type: 'text', match: [/current location/] },
  { key: 'motherTongue', label: 'Mother tongue', section: 'personal', type: 'text', match: [/native language|mother ?tou?n?gue/] },
  { key: 'languages', label: 'Languages known', section: 'personal', type: 'text', match: [/languages? known|^language$/] },

  // school
  { key: 'tenthPct', label: 'Class X %', section: 'school', type: 'pct', required: true, match: [/^(10(th)?|x|class x|class 10|sslc)( std| standard)? ?(percentage|%|marks)/] },
  { key: 'tenthBoard', label: 'Class X board', section: 'school', type: 'text', match: [/10th board/] },
  { key: 'tenthSchool', label: 'Class X school', section: 'school', type: 'text', match: [/10th school|school name \(10/] },
  { key: 'tenthYear', label: 'Class X year of passing', section: 'school', type: 'year', match: [/year of passing.*(10|class x$)/] },
  { key: 'twelfthPct', label: 'Class XII %', section: 'school', type: 'pct', required: true, match: [/^(12(th)?|xii|class xii|class 12|puc|hsc)( std| standard)? ?(percentage|%|marks)/] },
  { key: 'twelfthBoard', label: 'Class XII board', section: 'school', type: 'text', match: [/12th board/] },
  { key: 'twelfthSchool', label: 'Class XII school', section: 'school', type: 'text', match: [/12th school|school name ?\(12/] },
  { key: 'twelfthYear', label: 'Class XII year of passing', section: 'school', type: 'year', match: [/12th year|year of passing class xii/] },

  // ug
  { key: 'diplomaPct', label: 'Diploma %', section: 'ug', type: 'pct', match: [/diploma ?(%|percentage)/] },
  { key: 'diplomaInstitute', label: 'Diploma institute', section: 'ug', type: 'text', match: [/diploma institute/] },
  { key: 'diplomaYear', label: 'Diploma year of passing', section: 'ug', type: 'year', match: [/diploma year/] },
  { key: 'ugCourse', label: 'UG degree', section: 'ug', type: 'text', required: true, match: [/^ug course|^graduation (course|degree)|graduation couse/] },
  { key: 'ugStream', label: 'UG stream', section: 'ug', type: 'text', match: [/graduation stream/] },
  { key: 'ugPct', label: 'UG %', section: 'ug', type: 'pct', required: true, match: [/^(graduation|ug|degree)( \(ug\))? ?(percentage|%|marks|aggregate)/] },
  { key: 'ugYear', label: 'UG year of passing', section: 'ug', type: 'year', match: [/graduation.*(year|passout)|year of passing.*graduation/] },
  { key: 'ugInstitute', label: 'UG college', section: 'ug', type: 'text', match: [/graduation institute|ug institute/] },
  { key: 'ugUniversity', label: 'UG university', section: 'ug', type: 'text', match: [/^university name/] },

  // pg
  { key: 'pgPct', label: 'Current programme % (so far)', section: 'pg', type: 'pct', match: [/^pg (percentage|marks)|pgdm %|current programme|current (cgpa|percentage)|cgpa so far/] },
  { key: 'backlogs', label: 'Active backlogs', section: 'pg', type: 'number', match: [/backlog/] },
  { key: 'eduGap', label: 'Educational gap', section: 'pg', type: 'yesno', match: [/^educational gap/] },
  { key: 'eduGapReason', label: 'Gap reason', section: 'pg', type: 'text', match: [/specify the reason/] },

  // experience
  { key: 'internship', label: 'Done an internship', section: 'experience', type: 'yesno', match: [/done any internship/] },
  { key: 'internshipCompany', label: 'Internship company', section: 'experience', type: 'text', match: [/^if yes, company name$|^internship company|summer internship project company/] },
  { key: 'internshipRole', label: 'Internship role / area', section: 'experience', type: 'text', match: [/internship (role|specialization)/] },
  { key: 'internshipDuration', label: 'Internship duration', section: 'experience', type: 'text', match: [/duration of internship/] },
  { key: 'workExp', label: 'Work experience', section: 'experience', type: 'yesno', match: [/^job experience|fresher.?\/.?experienced/] },
  { key: 'expCompany', label: 'Company worked at', section: 'experience', type: 'text', match: [/company name 2|^organi[sz]ation$/] },
  { key: 'expYears', label: 'Years of experience', section: 'experience', type: 'text', match: [/years of experience|total experience|^experience/] },
  { key: 'designation', label: 'Designation', section: 'experience', type: 'text', match: [/^designation/] },
  { key: 'profGap', label: 'Professional gap', section: 'experience', type: 'text', match: [/professional gap/] },

  // preferences
  { key: 'relocate', label: 'Ready to relocate', section: 'preferences', type: 'yesno', match: [/ready to relocate|willing(ness)? to relocate/] },
  { key: 'prefLocations', label: 'Preferred job locations', section: 'preferences', type: 'text', match: [/preferred job location/] },
  { key: 'prefRoles', label: 'Preferred roles', section: 'preferences', type: 'text', match: [/^preferred role/] },
  { key: 'skills', label: 'Key skills', section: 'preferences', type: 'textarea', match: [/^skills|key skills/] },
  { key: 'certifications', label: 'Certifications', section: 'preferences', type: 'textarea', match: [/certif/] },
  { key: 'twoWheeler', label: 'Can ride a two-wheeler', section: 'preferences', type: 'yesno', match: [/two.?wheeler|2 wheeler/] },
  { key: 'drivingLicense', label: 'Valid driving licence', section: 'preferences', type: 'yesno', match: [/driving licen|valid dl/] },

  // documents
  { key: 'resumeUrl', label: 'Resume (Google Drive link)', section: 'documents', type: 'url', required: true, match: [/updated cv|resume|^cv/] },
  { key: 'photoUrl', label: 'Photograph (Drive link)', section: 'documents', type: 'url', match: [/photograph/] },
  { key: 'linkedin', label: 'LinkedIn profile', section: 'documents', type: 'url', match: [/linkedin/] },

  // kyc
  { key: 'aadhaar', label: 'Aadhaar number', section: 'kyc', type: 'text', sensitive: true, match: [/aadha+r/] },
  { key: 'pan', label: 'PAN', section: 'kyc', type: 'text', sensitive: true, match: [/^pan/] },
  { key: 'passport', label: 'Passport number', section: 'kyc', type: 'text', sensitive: true, match: [/passport no/] },
];

export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

// Fields the college owns. Students never edit these, whatever the policy says.
export const COLLEGE_OWNED = ['regNo', 'collegeId', 'course', 'department', 'batch', 'email'];

// Default: what a student may edit while their profile is unlocked.
export const DEFAULT_STUDENT_EDITABLE = FIELDS.map((f) => f.key).filter((k) => !COLLEGE_OWNED.includes(k) && !['spec1', 'spec2', 'firstName', 'lastName'].includes(k));

export const fullName = (s) => [s.firstName, s.lastName].filter(Boolean).join(' ').trim() || s.name || '';

// ---------- value normalisation (shared by importers and the API) ----------
export const normReg = (v) => String(v ?? '').toUpperCase().replace(/\s+/g, '').trim();
export const normEmail = (v) => String(v ?? '').trim().toLowerCase().replace(/\(at\)/g, '@');
export const last10 = (v) => String(v ?? '').replace(/\.0$/, '').replace(/\D/g, '').slice(-10);

export function normPct(v) {
  if (v === null || v === undefined) return '';
  const t = String(v).trim();
  if (!t || /^(nil|na|n\/a|-|\.|none)$/i.test(t)) return '';
  const cg = t.match(/^([0-9]+(?:\.[0-9]+)?)\s*(cgpa|gpa)/i);
  let n = parseFloat(t.replace(/[%\s]/g, ''));
  if (isNaN(n)) return '';
  if (n > 0 && n <= 1 && !cg) n = n * 100; // 0.82 -> 82
  else if (cg || (n > 1 && n <= 10)) n = n * 9.5; // CGPA (e.g. 6.29) -> approx % (9.5 multiplier)
  if (n > 100) return '';
  return Math.round(n * 100) / 100;
}

export function normSpec(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t || /^(nil|na|none|-|yet to choose|not decided)$/.test(t)) return '';
  if (/market/.test(t)) return 'Marketing';
  if (/financ/.test(t)) return 'Finance';
  if (/human|^hr/.test(t)) return 'Human Resources';
  if (/analytic|^ba$/.test(t)) return 'Business Analytics';
  if (/supply|scm|operation/.test(t) && /system/.test(t)) return 'Operations & Systems';
  if (/supply|scm|operation|logistic/.test(t)) return 'SCM / Operations';
  if (/health|hcm/.test(t)) return 'Health Care Management';
  if (/international/.test(t)) return 'International Business';
  return 'Other';
}

export function normCourse(v) {
  const t = String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return '';
  const k = t.replace(/[^a-z]/g, '');
  const rules = [[/^pgdm/, 'PGDM'], [/^mca/, 'MCA'], [/^bca/, 'BCA'], [/^mba/, 'MBA'], [/^bba/, 'BBA'], [/^mcom/, 'M.Com'], [/^bcom/, 'B.Com'], [/^mtech/, 'M.Tech'], [/^btech/, 'B.Tech'], [/^be(?![a-z])|^be$|^bachelorofengineering/, 'B.E.'], [/^msc/, 'M.Sc'], [/^bsc/, 'B.Sc'], [/^ba$|^bachelorofarts/, 'BA']];
  for (const [re, out] of rules) if (re.test(k)) return out;
  if (/pgdm/.test(k)) return 'PGDM';
  if (/mba/.test(k)) return 'MBA';
  return String(v).trim();
}

export function normYesNo(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return '';
  if (/^(y|yes|true|1|experienced)/.test(t)) return 'Yes';
  if (/^(n|no|false|0|fresher)/.test(t)) return 'No';
  return String(v).trim();
}

export function normDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(v)) { const r = new Date(v.getTime() + 30000); return `${r.getFullYear()}-${String(r.getMonth() + 1).padStart(2, '0')}-${String(r.getDate()).padStart(2, '0')}`; } // local calendar day = what the cell showed
  const t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  if (/^\d{5}$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + +t * 86400000); return d.toISOString().slice(0, 10); }
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (!m) return '';
  let a = +m[1], b = +m[2], y = +m[3];
  if (y < 100) y += 2000;
  // Google Forms in India export mm/dd/yyyy; if first part > 12 it must be dd/mm
  const [mo, d] = a > 12 ? [b, a] : [a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function normalizeValue(key, v) {
  const f = FIELD[key];
  if (!f) return v;
  if (v === null || v === undefined) return '';
  switch (f.type) {
    case 'pct': return normPct(v);
    case 'number': { const t = String(v).trim().toLowerCase(); if (!t) return ''; if (/^(no|nil|none|na)$/.test(t)) return 0; if (/^yes/.test(t)) return 1; const n = parseInt(t, 10); return isNaN(n) ? '' : n; }
    case 'year': { const m = String(v).match(/(19|20)\d{2}(?!.*(19|20)\d{2})/); return m ? +m[0] : (/^\d{2}$/.test(String(v).trim()) ? 2000 + +String(v).trim() : ''); }
    case 'date': return normDate(v);
    case 'email': return normEmail(v);
    case 'tel': return last10(v);
    case 'yesno': return normYesNo(v);
    case 'select':
      if (key === 'spec1' || key === 'spec2') return normSpec(v);
      if (key === 'course') return normCourse(v);
      if (key === 'gender') { const t = String(v).trim().toLowerCase(); return t.startsWith('m') ? 'Male' : t.startsWith('f') ? 'Female' : t ? 'Other' : ''; }
      return String(v).trim();
    default: {
      let s = String(v).trim();
      if (key === 'aadhaar') s = s.replace(/\D/g, '');
      if (key === 'pan') s = s.toUpperCase();
      return s;
    }
  }
}

// Map spreadsheet headers to field keys. Returns { map: {header: key}, unmapped: [header] }.
export function mapHeaders(headers) {
  const map = {}, used = new Set(), unmapped = [];
  for (const h of headers) {
    const k = String(h ?? '').toLowerCase().replace(/\s+/g, ' ').replace(/[\n\r]/g, ' ').trim();
    if (!k || /^(s\.? ?no|sl\.? ?no|timestamp|score|column\d*|signature)$/.test(k)) { if (k) unmapped.push(h); continue; }
    let hit = null;
    // Exact label match first (our own export/template headers)
    const exact = FIELDS.find((f) => f.label.toLowerCase() === k || f.key.toLowerCase() === k);
    if (exact) hit = exact.key;
    if (!hit) for (const f of FIELDS) { if (used.has(f.key)) continue; if (f.match && f.match.some((re) => re.test(k))) { hit = f.key; break; } }
    if (!hit && /^(name|student full name|name of the student|student name|full name)$/.test(k)) hit = '__name';
    if (hit && !used.has(hit)) { used.add(hit); map[h] = hit; } else unmapped.push(h);
  }
  return { map, unmapped };
}

export function splitName(full) {
  const t = String(full ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return { firstName: '', lastName: '' };
  const parts = t.split(' ');
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

export function titleCase(s) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t.toLowerCase().replace(/(^|[\s.(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

export function profileCompleteness(s) {
  const req = FIELDS.filter((f) => f.required);
  const done = req.filter((f) => s[f.key] !== '' && s[f.key] !== null && s[f.key] !== undefined).length;
  return { done, total: req.length, pct: Math.round((done / req.length) * 100), missing: req.filter((f) => s[f.key] === '' || s[f.key] == null).map((f) => f.label) };
}
