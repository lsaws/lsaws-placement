import { useMemo, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Chip, Empty, ExportMenu } from '../ui.jsx';
import { fullName, last10 } from '../../shared/fields.js';
import { batchNames, programmesOf, specialisationsOf } from '../../shared/structure.js';
import { todayISO } from '../lib/format.js';
import { downloadXlsx, downloadJson } from '../lib/sheets.js';

export default function DataHealth() {
  const st = useStore();
  const [open, setOpen] = useState(null);
  const checks = useMemo(() => {
    const S = st.allStudents, structure = st.settings.structure;
    const dup = (key) => { const m = new Map(); S.forEach((s) => { const k = key(s); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(s); }); return [...m.values()].filter((g) => g.length > 1).flat(); };
    const nameKey = (s) => fullName(s).toLowerCase().replace(/[^a-z]/g, '');
    const bn = new Set(batchNames(structure));
    const out = [
      { k: 'dupEmail', l: 'Same email on two or more students', why: 'Only one of them can sign in. Usually a mistyped register number — merge or correct.', tone: 'bad', list: dup((s) => String(s.email || '').toLowerCase()) },
      { k: 'dupMobile', l: 'Same mobile number on two or more students', why: 'First-time activation needs a unique mobile.', tone: 'bad', list: dup((s) => last10(s.mobile)) },
      { k: 'dupName', l: 'Same name in the same batch', why: 'Could be one student entered twice with different register numbers.', tone: 'warn', list: dup((s) => nameKey(s) && `${s.batch}|${nameKey(s)}`) },
      { k: 'noEmail', l: 'No email', why: 'The student cannot sign in or activate.', tone: 'bad', list: S.filter((s) => !s.email) },
      { k: 'badEmail', l: 'Email looks invalid', why: 'Check for typos such as missing “.com”.', tone: 'warn', list: S.filter((s) => s.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(s.email)) },
      { k: 'noMobile', l: 'No valid 10-digit mobile', why: 'Needed for first-time activation and for companies.', tone: 'warn', list: S.filter((s) => last10(s.mobile).length !== 10) },
      { k: 'noResume', l: 'No resume link', why: 'Students without a resume cannot apply where a resume is required.', tone: 'warn', list: S.filter((s) => !s.resumeUrl) },
      { k: 'noBatch', l: 'Batch missing or not in the structure', why: 'Batch filters and eligibility depend on it.', tone: 'warn', list: S.filter((s) => !s.batch || (bn.size && !bn.has(s.batch))) },
      { k: 'badProg', l: 'Programme not in the structure for their batch', why: 'Add the programme in Batches & programmes, or correct the student.', tone: 'warn', list: S.filter((s) => s.batch && bn.has(s.batch) && (!s.course || !programmesOf(structure, s.batch).includes(s.course))) },
      { k: 'badSpec', l: 'Specialisation not offered in their programme', why: 'Eligibility by specialisation would miss them.', tone: 'warn', list: S.filter((s) => { const o = specialisationsOf(structure, s.batch, s.course); return o.length && [s.spec1, s.spec2].some((x) => x && !o.includes(x)); }) },
      { k: 'noMarks', l: 'Marks missing (X, XII or UG)', why: 'Students with missing marks fail any minimum-% rule.', tone: 'warn', list: S.filter((s) => ['tenthPct', 'twelfthPct', 'ugPct'].some((k) => s[k] === '' || s[k] == null)) },
      { k: 'notActivated', l: 'Never signed in', why: 'Remind them to activate with email + register number + mobile.', tone: '', list: S.filter((s) => !st.accounts[s.id]) },
    ];
    return out;
  }, [st.allStudents, st.settings.structure, st.accounts]);
  const rowsOf = (c) => [['Name', 'Register no.', 'Batch', 'Programme', 'Specialisation', 'Email', 'Mobile'], ...c.list.map((s) => [fullName(s), s.regNo, s.batch, s.course, [s.spec1, s.spec2].filter(Boolean).join(' / '), s.email, s.mobile])];
  const total = checks.reduce((n, c) => n + (c.tone === 'bad' ? c.list.length : 0), 0);
  return <>
    <PageHead title="Data quality" sub="Problems in the student master record that block sign-in, eligibility or reports. Click a check to see the students; click a student to fix the profile.">
      <ExportMenu label="Export all issues" onExcel={() => downloadXlsx(`${st.settings.shortName}-data-quality-${todayISO()}.xlsx`, checks.filter((c) => c.list.length).map((c) => ({ name: c.l.slice(0, 31), rows: rowsOf(c) })))} onJson={() => downloadJson(`${st.settings.shortName}-data-quality-${todayISO()}.json`, checks.map((c) => ({ check: c.l, count: c.list.length, students: c.list.map((s) => ({ regNo: s.regNo, name: fullName(s), batch: s.batch, email: s.email, mobile: s.mobile })) })))} />
    </PageHead>
    {total === 0 && <div className="note ok mb">No blocking problems. {st.allStudents.length} students checked.</div>}
    <div className="card">{checks.map((c) => <div key={c.k}>
      <div className="list-row" style={{ padding: '12px 18px', cursor: c.list.length ? 'pointer' : 'default' }} onClick={() => c.list.length && setOpen(open === c.k ? null : c.k)}>
        <div className="grow"><b>{c.l}</b><div className="xs muted">{c.why}</div></div>
        <Chip tone={c.list.length ? c.tone : 'ok'}>{c.list.length ? `${c.list.length} students` : 'All good'}</Chip>
      </div>
      {open === c.k && <div style={{ padding: '0 18px 14px', maxHeight: 360, overflow: 'auto' }}>
        <table className="tbl"><thead><tr><th>Student</th><th>Batch</th><th>Programme</th><th>Email</th><th>Mobile</th></tr></thead><tbody>
          {c.list.map((s) => <tr key={s.id} className="click" onClick={() => st.openStudent(s.id)}><td><b>{fullName(s) || '—'}</b> <span className="xs muted">{s.regNo}</span></td><td>{s.batch || '—'}</td><td>{s.course || '—'}{s.spec1 ? ` · ${s.spec1}` : ''}</td><td className="small">{s.email || '—'}</td><td className="small">{s.mobile || '—'}</td></tr>)}
        </tbody></table>
      </div>}
    </div>)}
      {!st.allStudents.length && <Empty title="No students yet" />}
    </div>
  </>;
}
