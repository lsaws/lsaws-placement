// Spreadsheet -> records parsing shared by the importers (plain JS, no React).
import { mapHeaders, splitName, titleCase, normReg, normEmail } from '../../shared/fields.js';
import { headerIndex } from './format.js';
import { dateToYMD, normDeadline } from '../../shared/time.js';

// Turn sheet rows into profile objects using a header -> field map.
export function rowsToProfiles(rows, hIdx, map) {
  const head = rows[hIdx] || [];
  const out = [];
  for (let i = hIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const p = { __row: i + 1 };
    head.forEach((h, c) => {
      const k = map[c]; if (!k) return;
      const v = r[c];
      if (v === '' || v == null) return;
      if (k === '__name') Object.assign(p, Object.fromEntries(Object.entries(splitName(titleCase(v))).filter(([, x]) => x)));
      else if (k === 'firstName' || k === 'lastName') p[k] = titleCase(v);
      else p[k] = v instanceof Date ? dateToYMD(v) : v;
    });
    if (Object.keys(p).length > 1) out.push(p);
  }
  return out;
}

/* ---------- consolidated workbook (past drives, applications, offers) ---------- */
const COL = (row, ...names) => { for (const n of names) { const k = Object.keys(row).find((h) => h.trim().toLowerCase() === n); if (k && row[k] !== '' && row[k] != null) return row[k]; } return ''; };
const asDate = (v) => (v instanceof Date ? dateToYMD(v) : String(v || '').slice(0, 10));
function sheetObjects(sheet) {
  if (!sheet) return [];
  const h = headerIndex(sheet.rows); const head = sheet.rows[h] || [];
  return sheet.rows.slice(h + 1).map((r) => Object.fromEntries(head.map((k, i) => [String(k), r[i]]))).filter((o) => Object.values(o).some((v) => v !== '' && v != null));
}
export function parseWorkbook(sheets) {
  const by = (n) => sheets.find((s) => s.name.trim().toLowerCase() === n);
  const out = { students: [], companies: [], drives: [], applications: [], offers: [] };
  const sSheet = by('students');
  if (sSheet) { const h = headerIndex(sSheet.rows); const { map } = mapHeaders(sSheet.rows[h] || []); const bc = {}; (sSheet.rows[h] || []).forEach((hd, c) => { if (map[hd]) bc[c] = map[hd]; }); out.students = rowsToProfiles(sSheet.rows, h, bc).map(({ __row, ...p }) => p); }
  out.companies = sheetObjects(by('companies')).map((r) => ({ name: COL(r, 'company', 'name', 'company name'), industry: COL(r, 'industry'), city: COL(r, 'city'), website: COL(r, 'website'), notes: COL(r, 'notes'), contacts: [{ name: COL(r, 'hr name'), email: COL(r, 'hr email'), phone: String(COL(r, 'hr phone')) }] })).filter((x) => x.name);
  out.drives = sheetObjects(by('drives')).map((r) => ({
    companyName: String(COL(r, 'company', 'company name')).trim(), role: String(COL(r, 'role', 'job role')).trim(), type: COL(r, 'type'), status: COL(r, 'status'),
    ctc: String(COL(r, 'ctc (lpa)', 'ctc')), ctcText: String(COL(r, 'pay details')), location: COL(r, 'location'), received: asDate(COL(r, 'received')), deadline: normDeadline(COL(r, 'apply by', 'deadline')), driveDate: asDate(COL(r, 'drive date')),
    description: COL(r, 'description'), process: COL(r, 'selection process'), hrName: COL(r, 'hr name'), hrEmail: COL(r, 'hr email'), hrPhone: String(COL(r, 'hr phone')), openings: String(COL(r, 'openings')),
    workMode: COL(r, 'work mode'), bond: COL(r, 'bond'), stipend: String(COL(r, 'stipend')), jdLink: COL(r, 'jd link', 'job description link'),
    ...(() => { const jd = { about: COL(r, 'about the company'), overview: COL(r, 'role overview'), responsibilities: COL(r, 'key responsibilities', 'responsibilities'), requirements: COL(r, 'who should apply', 'requirements'), perks: COL(r, 'pay, perks & benefits', 'perks'), timings: COL(r, 'work location, shift & timings', 'timings'), documents: COL(r, 'documents to carry'), reporting: COL(r, 'reporting instructions & dress code'), skills: String(COL(r, 'skills')).split(',').map((x) => x.trim()).filter(Boolean) }; return Object.values(jd).some((v) => (Array.isArray(v) ? v.length : v)) ? { jd } : {}; })(),
    ...(COL(r, 'rounds') ? { stages: String(COL(r, 'rounds')).split(/\s*(?:→|->|>|\|)\s*/).filter(Boolean) } : {}),
  })).filter((d) => d.companyName);
  out.applications = sheetObjects(by('applications')).map((r) => {
    const answers = {}; Object.entries(r).forEach(([k, v]) => { if (/^q:\s*/i.test(k) && v !== '') answers[k.replace(/^q:\s*/i, '')] = String(v); });
    return { regNo: normReg(COL(r, 'register no', 'register number', 'university register number')), email: normEmail(COL(r, 'email')), companyName: String(COL(r, 'company')).trim(), role: String(COL(r, 'role', 'job role')).trim(), stage: COL(r, 'stage', 'round', 'status'), lastRound: COL(r, 'last round', 'last round reached'), attendance: COL(r, 'attendance'), remarks: COL(r, 'remarks'), appliedAt: asDate(COL(r, 'applied on', 'applied')), answers };
  }).filter((a) => (a.regNo || a.email) && a.companyName);
  out.offers = sheetObjects(by('offers')).map((r) => ({ regNo: normReg(COL(r, 'register no', 'register number')), email: normEmail(COL(r, 'email')), company: String(COL(r, 'company')).trim(), role: COL(r, 'role'), type: COL(r, 'type') || 'Full-time', ctc: String(COL(r, 'ctc (lpa)', 'ctc')), offerDate: asDate(COL(r, 'offer date')), joiningDate: asDate(COL(r, 'joining date')), status: COL(r, 'status') || 'Offered', letter: COL(r, 'offer letter', 'letter') })).filter((o) => (o.regNo || o.email) && o.company);
  return out;
}


// Parse a single-entity file (Excel sheet or JSON) as one sheet of the workbook format.
// entity: 'drives' | 'offers' | 'companies' | 'applications'
export function parseEntity(sheets, entity) {
  const named = sheets.find((s) => s.name.trim().toLowerCase() === entity || (entity === 'drives' && /opportunit/i.test(s.name)));
  const sh = named || sheets[0];
  if (!sh) return [];
  return parseWorkbook([{ ...sh, name: entity }])[entity] || [];
}
