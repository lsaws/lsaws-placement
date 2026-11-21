import { useMemo, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Seg, ExportMenu } from '../ui.jsx';
import { Bars, placementStats } from './Dashboard.jsx';
import { ACTIVE_OFFER, reachedOffer } from '../../shared/stages.js';
import { COURSES, fullName } from '../../shared/fields.js';
import { todayISO, ratio } from '../lib/format.js';
import { downloadXlsx, downloadJson } from '../lib/sheets.js';
import { driveCounts } from './Drives.jsx';
import { studentExportRows } from './Students.jsx';

export default function Reports() {
  const st = useStore();
  const [course, setCourse] = useState('');
  const [batch, setBatch] = useState(st.scopeBatch || '');
  const students = useMemo(() => st.allStudents.filter((s) => (!course || s.course === course) && (!batch || s.batch === batch)), [st.allStudents, course, batch]);
  const p = placementStats(st, students);
  const ids = new Set(students.map((s) => s.id));

  const group = (key) => {
    const m = {};
    students.forEach((s) => { const k = s[key] || 'Not set'; m[k] = m[k] || { t: 0, p: 0, o: 0 }; m[k].t++; if (s.placementStatus === 'Placed') m[k].p++; if (['Opted out', 'Higher studies'].includes(s.placementStatus)) m[k].o++; });
    return Object.entries(m).map(([k, x]) => ({ k, ...x, rate: ratio(x.p, x.t - x.o) })).sort((a, b) => b.t - a.t);
  };
  const byCourse = group('course'), bySpec = group('spec1'), byGender = group('gender');
  const companies = useMemo(() => {
    const m = {};
    for (const d of st.drives) {
      const apps = (st.appsByDrive.get(d.id) || []).filter((a) => ids.has(a.studentId));
      const c = driveCounts(d, apps);
      const k = d.companyName || '—';
      m[k] = m[k] || { k, drives: 0, applied: 0, short: 0, sel: 0, ctc: 0 };
      m[k].drives++; m[k].applied += c.applied; m[k].short += c.shortlisted; m[k].sel += c.selected; m[k].ctc = Math.max(m[k].ctc, +d.ctc || 0);
    }
    return Object.values(m).sort((a, b) => b.sel - a.sel || b.applied - a.applied);
  }, [st.drives, st.appsByDrive, ids]);
  const ctcBands = useMemo(() => {
    const best = new Map();
    st.offers.filter((o) => ids.has(o.studentId) && ACTIVE_OFFER.includes(o.status)).forEach((o) => { const v = +o.ctc || 0; best.set(o.studentId, Math.max(best.get(o.studentId) || 0, v)); });
    const bands = [['Below 3 LPA', 0, 3], ['3 – 4.99 LPA', 3, 5], ['5 – 6.99 LPA', 5, 7], ['7 – 9.99 LPA', 7, 10], ['10 LPA and above', 10, 1e9]];
    const vals = [...best.values()];
    return [...bands.map(([l, a, b]) => ({ l, v: vals.filter((x) => x > 0 && x >= a && x < b).length })), { l: 'CTC not recorded', v: vals.filter((x) => !x).length }];
  }, [st.offers, ids]);
  const activity = useMemo(() => {
    const per = students.map((s) => (st.appsByStudent.get(s.id) || []).filter((a) => a.stage !== 'Withdrawn').length);
    return [{ l: 'No applications', v: per.filter((n) => n === 0).length }, { l: '1 – 2', v: per.filter((n) => n >= 1 && n <= 2).length }, { l: '3 – 5', v: per.filter((n) => n >= 3 && n <= 5).length }, { l: '6 or more', v: per.filter((n) => n >= 6).length }];
  }, [students, st.appsByStudent]);

  const exportAll = () => {
    const tbl = (rows, label) => [[label, 'Students', 'Placed', 'Opted out / higher studies', 'Placement %'], ...rows.map((r) => [r.k, r.t, r.p, r.o, r.rate])];
    const offers = st.offers.filter((o) => ids.has(o.studentId)).map((o) => { const s = st.sById.get(o.studentId) || {}; return [fullName(s), s.regNo, s.course, s.spec1, o.company, o.role, o.type, o.ctc, o.offerDate, o.joiningDate, o.status]; });
    downloadXlsx(`${st.settings.shortName}-placement-report-${todayISO()}.xlsx`, [
      { name: 'Summary', rows: [['Measure', 'Value'], ['Students', p.total], ['Seeking placement', p.interested], ['Placed', p.placed], ['Placement %', p.rate], ['Active offers', p.offers], ['Highest CTC (LPA)', p.highest], ['Average CTC (LPA)', p.avg], ['Median CTC (LPA)', p.median], ['Opportunities', st.drives.length]] },
      { name: 'By programme', rows: tbl(byCourse, 'Programme') }, { name: 'By major', rows: tbl(bySpec, 'Major') }, { name: 'By gender', rows: tbl(byGender, 'Gender') },
      { name: 'Company-wise', rows: [['Company', 'Opportunities', 'Applied', 'Shortlisted', 'Selected', 'Highest CTC'], ...companies.map((c) => [c.k, c.drives, c.applied, c.short, c.sel, c.ctc || ''])] },
      { name: 'Offers', rows: [['Student', 'Register no.', 'Programme', 'Major', 'Company', 'Role', 'Type', 'CTC (LPA)', 'Offer date', 'Joining date', 'Status'], ...offers] },
      { name: 'Students', rows: studentExportRows(students, st, { hideSensitive: true }) },
    ]);
  };
  const Table = ({ rows, label }) => <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{label}</th><th className="num">Students</th><th className="num">Placed</th><th className="num">Opted out</th><th className="num">Placed %</th></tr></thead><tbody>{rows.map((r) => <tr key={r.k}><td>{r.k}</td><td className="num">{r.t}</td><td className="num">{r.p}</td><td className="num">{r.o}</td><td className="num"><b>{r.rate}%</b></td></tr>)}</tbody></table></div>;

  return <>
    <PageHead title="Reports" sub="Placement numbers for NAAC / NIRF returns, management reviews and brochures."><ExportMenu label="Download report" onExcel={exportAll} onJson={() => downloadJson(`${st.settings.shortName}-placement-report-${todayISO()}.json`, { generatedAt: new Date().toISOString(), filters: { programme: course || 'All', batch: batch || 'All' }, summary: p, byProgramme: byCourse, byMajor: bySpec, byGender, companyWise: companies, ctcBands })} /></PageHead>
    <div className="toolbar"><Seg value={course} onChange={setCourse} items={[{ k: '', l: 'All programmes' }, ...[...new Set(st.allStudents.map((s) => s.course).filter(Boolean))].map((c) => ({ k: c, l: c }))]} />
      <select className="select" style={{ width: 'auto' }} value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Batch"><option value="">All batches</option>{[...new Set([...st.batchesAll, ...st.allStudents.map((s) => s.batch).filter(Boolean)])].map((b) => <option key={b}>{b}</option>)}</select></div>
    <div className="stats">
      <div className="stat"><div className="v">{p.total}</div><div className="l">students</div></div>
      <div className="stat"><div className="v">{p.placed}</div><div className="l">placed</div><div className="s">{p.rate}% of {p.interested} seeking</div></div>
      <div className="stat"><div className="v">{p.offers}</div><div className="l">offers</div></div>
      <div className="stat"><div className="v">{p.highest || '—'}</div><div className="l">highest LPA</div></div>
      <div className="stat"><div className="v">{p.avg || '—'}</div><div className="l">average LPA</div></div>
      <div className="stat"><div className="v">{p.median || '—'}</div><div className="l">median LPA</div></div>
    </div>
    <div className="grid2">
      <div className="card pad"><h3>By programme</h3><Table rows={byCourse} label="Programme" /></div>
      <div className="card pad"><h3>By major</h3><Table rows={bySpec} label="Major" /></div>
      <div className="card pad"><h3>Best offer per placed student</h3><Bars rows={ctcBands} /></div>
      <div className="card pad"><h3>Applications per student</h3><Bars rows={activity} /></div>
      <div className="card pad"><h3>By gender</h3><Table rows={byGender} label="Gender" /></div>
      <div className="card pad" style={{ gridColumn: '1 / -1' }}><h3>Company-wise</h3><div className="tbl-wrap" style={{ maxHeight: 480 }}><table className="tbl"><thead><tr><th>Company</th><th className="num">Opportunities</th><th className="num">Applied</th><th className="num">Shortlisted</th><th className="num">Selected</th><th className="num">Highest CTC</th></tr></thead><tbody>{companies.map((c) => <tr key={c.k}><td><b>{c.k}</b></td><td className="num">{c.drives}</td><td className="num">{c.applied}</td><td className="num">{c.short}</td><td className="num">{c.sel}</td><td className="num">{c.ctc ? `${c.ctc} LPA` : '—'}</td></tr>)}</tbody></table></div></div>
    </div>
  </>;
}
