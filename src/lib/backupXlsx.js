// The whole database as one Excel workbook in the same layout the importer reads (round-trips).
import { FIELDS, fullName } from '../../shared/fields.js';
import { stageList } from '../../shared/stages.js';
import { JD_SECTIONS } from '../components/JobDescription.jsx';

export function workbookSheets(st, { hideSensitive = false } = {}) {
  const fs = FIELDS.filter((f) => !(hideSensitive && f.sensitive));
  const sById = st.sById, dById = st.dById;
  const students = [[...fs.map((f) => f.label), 'Placement status'], ...st.allStudents.map((s) => [...fs.map((f) => s[f.key] ?? ''), s.placementStatus || 'Unplaced'])];
  const companies = [['Company', 'Industry', 'City', 'Website', 'HR name', 'HR email', 'HR phone', 'Notes'], ...st.companies.map((c) => [c.name, c.industry, c.city, c.website, c.contacts?.[0]?.name, c.contacts?.[0]?.email, c.contacts?.[0]?.phone, c.notes])];
  const drives = [['Company', 'Role', 'Type', 'Status', 'CTC (LPA)', 'Pay details', 'Location', 'Work mode', 'Received', 'Apply by', 'Drive date', 'Openings', 'Bond', 'Stipend', 'JD link', 'Rounds', 'HR name', 'HR email', 'HR phone', 'Skills', ...JD_SECTIONS.map((x) => x.l), 'Description', 'Selection process'],
    ...st.allDrives.map((d) => [d.companyName, d.role, d.type, d.status, d.ctc, d.ctcText, d.location, d.workMode, d.received, (d.deadline || '').replace('T', ' '), d.driveDate, d.openings, d.bond, d.stipend, d.jdLink, stageList(d).join(' → '), d.hrName, d.hrEmail, d.hrPhone, (d.jd?.skills || []).join(', '), ...JD_SECTIONS.map((x) => d.jd?.[x.k] || ''), d.description, d.process])];
  const qLabels = new Map(); st.allDrives.forEach((d) => (d.questions || []).forEach((q) => qLabels.set(q.id, q.label)));
  const ansKeys = [...new Set(st.apps.flatMap((a) => Object.keys(a.answers || {})))];
  const applications = [['Register No', 'Email', 'Student', 'Company', 'Role', 'Stage', 'Last round', 'Attendance', 'Remarks', 'Applied on', ...ansKeys.map((k) => 'Q: ' + (qLabels.get(k) || k))],
    ...st.apps.map((a) => { const s = sById.get(a.studentId) || {}, d = dById.get(a.driveId) || {}; const l = stageList(d); const last = [...(a.history || [])].reverse().find((h) => l.includes(h.stage))?.stage || ''; return [s.regNo, s.email, fullName(s), d.companyName, d.role, a.stage, last, a.attendance, a.remarks, String(a.created || '').slice(0, 10), ...ansKeys.map((k) => a.answers?.[k] ?? '')]; })];
  const offers = [['Register No', 'Email', 'Student', 'Company', 'Role', 'Type', 'CTC (LPA)', 'Location', 'Offer date', 'Joining date', 'Status', 'Offer letter'], ...st.offers.map((o) => { const s = sById.get(o.studentId) || {}; return [s.regNo, s.email, fullName(s), o.company, o.role, o.type, o.ctc, o.location, o.offerDate, o.joiningDate, o.status, o.letter]; })];
  const notices = [['Title', 'Message', 'Link', 'Date', 'Pinned', 'Visible'], ...st.notices.map((n) => [n.title, n.body, n.link, n.date, n.pinned ? 'Yes' : 'No', n.published === false ? 'No' : 'Yes'])];
  return [{ name: 'Students', rows: students }, { name: 'Companies', rows: companies }, { name: 'Drives', rows: drives }, { name: 'Applications', rows: applications }, { name: 'Offers', rows: offers }, { name: 'Notices', rows: notices }];
}
