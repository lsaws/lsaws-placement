import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Empty, Seg, SearchBox, ExportMenu, CompanyLogo, Modal, useSort, sortRows, usePager, useDebounced, useToast, SortMenu, Countdown } from '../ui.jsx';
import { readAny, downloadJson } from '../lib/sheets.js';
import { parseEntity } from '../lib/workbook.js';
import { JD_SECTIONS } from '../components/JobDescription.jsx';
import { runWorkbookImport } from '../lib/importRun.js';
import { post } from '../lib/api.js';
import { DRIVE_STATUS, stageList, isClosed, reachedOffer } from '../../shared/stages.js';
import { checkEligibility } from '../../shared/eligibility.js';
import { fmtShort, lpa, daysLeft, todayISO } from '../lib/format.js';
import { downloadXlsx } from '../lib/sheets.js';
import DriveEditor from './DriveEditor.jsx';
import { fmtDeadline, deadlineAt } from '../../shared/time.js';

// When an opportunity 'happened', for newest-first ordering: drive date, else deadline, else when it was received / published / added.
export const driveWhen = (d) => d.driveDate || d.deadline || d.received || String(d.publishedAt || d.created || '').slice(0, 10);
export const DRIVE_SORTS = [{ k: 'created', dir: 'desc', l: 'Newest first' }, { k: 'created', dir: 'asc', l: 'Oldest first' }, { k: 'deadline', dir: 'asc', l: 'Deadline, soonest' }, { k: 'company', dir: 'asc', l: 'Company A–Z' }, { k: 'ctc', dir: 'desc', l: 'Highest CTC' }, { k: 'applied', dir: 'desc', l: 'Most applied' }];

export const DS_TONE = { Draft: '', Open: 'ok', 'Applications closed': 'warn', 'In progress': 'info', Completed: 'brand', Cancelled: 'bad' };

export function driveCounts(d, apps, students, activeOfferCount) {
  const l = stageList(d);
  const live = apps.filter((a) => a.stage !== 'Withdrawn');
  const short = l.indexOf('Shortlisted');
  return {
    eligible: students ? students.filter((s) => checkEligibility(s, d.eligibility, { offers: activeOfferCount(s.id), drive: d }).ok).length : null,
    applied: live.length,
    inProcess: live.filter((a) => !isClosed(a.stage) && !reachedOffer(d, a.stage)).length,
    shortlisted: live.filter((a) => { const i = l.indexOf(a.stage); if (i >= (short >= 0 ? short : 2)) return true; if (isClosed(a.stage)) return (a.history || []).some((h) => l.indexOf(h.stage) >= (short >= 0 ? short : 2)); return false; }).length,
    selected: live.filter((a) => reachedOffer(d, a.stage)).length,
  };
}

export default function Drives() {
  const st = useStore();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [f, setF] = useState('all');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState(null);
  const [sort, th, setSort] = useSort({ key: 'created', dir: 'desc' });

  const rows = useMemo(() => st.drives.map((d) => ({ d, c: driveCounts(d, st.appsByDrive.get(d.id) || [], st.students, st.activeOfferCount) })), [st.drives, st.appsByDrive, st.students, st.activeOfferCount]);
  const list = useMemo(() => {
    const t = dq.toLowerCase();
    const l = rows.filter(({ d }) => (f === 'all' || (f === 'live' ? ['Open', 'Applications closed', 'In progress'].includes(d.status) : d.status === f)) && (!type || d.type === type) && (!t || `${d.companyName} ${d.role} ${d.location} ${d.type}`.toLowerCase().includes(t)));
    return sortRows(l, sort, { created: (r) => driveWhen(r.d), company: (r) => r.d.companyName?.toLowerCase(), deadline: (r) => (r.d.deadline ? deadlineAt(r.d.deadline) : ''), ctc: (r) => (r.d.ctc === '' || r.d.ctc == null ? '' : +r.d.ctc), applied: (r) => r.c.applied, selected: (r) => r.c.selected, eligible: (r) => r.c.eligible, status: (r) => r.d.status });
  }, [rows, dq, f, type, sort]);
  const pg = usePager(list, 40);
  const cnt = (k) => (k === 'all' ? st.drives.length : k === 'live' ? st.drives.filter((d) => ['Open', 'Applications closed', 'In progress'].includes(d.status)).length : st.drives.filter((d) => d.status === k).length);

  const [importing, setImporting] = useState(false);
  const exportJson = () => downloadJson(`${st.settings.shortName}-opportunities-${todayISO()}.json`, { exportedAt: new Date().toISOString(), opportunities: list.map(({ d, c }) => { const { form, ...rest } = d; return { ...rest, googleForm: form?.token ? (form.enabled === false ? 'switched off' : 'connected') : '', counts: c }; }) });
  const exportAll = () => downloadXlsx(`${st.settings.shortName}-opportunities-${todayISO()}.xlsx`, [{ name: 'Opportunities', rows: [['Company', 'Role', 'Type', 'Status', 'CTC (LPA)', 'Pay details', 'Location', 'Received', 'Apply by', 'Drive date', 'Openings', 'Eligible', 'Applied', 'Shortlisted', 'In process', 'Selected', 'Rounds', 'HR name', 'HR email', 'HR phone', 'Work mode', 'Bond', 'Stipend', 'JD link', 'Skills', ...JD_SECTIONS.map((x) => x.l), 'Description', 'Selection process'], ...list.map(({ d, c }) => [d.companyName, d.role, d.type, d.status, d.ctc, d.ctcText, d.location, d.received, (d.deadline || '').replace('T', ' '), d.driveDate, d.openings, c.eligible, c.applied, c.shortlisted, c.inProcess, c.selected, stageList(d).join(' → '), d.hrName, d.hrEmail, d.hrPhone, d.workMode, d.bond, d.stipend, d.jdLink, (d.jd?.skills || []).join(', '), ...JD_SECTIONS.map((x) => d.jd?.[x.k] || ''), d.description, d.process])] }]);

  return <>
    <PageHead title="Opportunities" sub="Every company drive and internship: who is eligible, who applied, and where each candidate stands.">
      <ExportMenu onExcel={exportAll} onJson={exportJson} />
      {st.canWrite && <button className="btn" onClick={() => setImporting(true)}><Icon n="up" />Import</button>}
      {st.canWrite && <button className="btn" onClick={() => setEditing({ __jd: true })} title="Paste the company's email or drop the JD files"><Icon n="file" />From a JD</button>}
      {st.canWrite && <button className="btn primary" onClick={() => setEditing({})}><Icon n="plus" />New opportunity</button>}
    </PageHead>
    <div className="toolbar">
      <SearchBox value={q} onChange={setQ} placeholder="Search company, role, location…" style={{ flex: '1 1 260px', maxWidth: 380 }} />
      <Seg value={f} onChange={setF} items={[{ k: 'all', l: 'All', n: cnt('all') }, { k: 'live', l: 'Active', n: cnt('live') }, ...DRIVE_STATUS.filter((x) => cnt(x)).map((x) => ({ k: x, l: x, n: cnt(x) }))]} />
      <select className="select" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{[...new Set(st.drives.map((d) => d.type).filter(Boolean))].map((x) => <option key={x}>{x}</option>)}</select>
    <SortMenu options={DRIVE_SORTS} sort={sort} onChange={setSort} /></div>
    <div className="card fill">{list.length ? <><div className="tbl-wrap"><table className="tbl">
      <thead><tr>{th('Company & role', 'company', 'sc1')}{th('CTC', 'ctc', 'num')}{th('Apply by', 'deadline')}<th>Drive</th>{th('Eligible', 'eligible', 'num')}{th('Applied', 'applied', 'num')}<th className="num">Shortlisted</th>{th('Selected', 'selected', 'num')}{th('Status', 'status')}</tr></thead>
      <tbody>{pg.items.map(({ d, c }) => {
        return <tr key={d.id} className="click" onClick={() => nav(`/staff/opportunities/${d.id}`)}>
          <td className="sc1" style={{ minWidth: 260 }}><div className="co-cell"><CompanyLogo company={st.companyOf(d)} name={d.companyName} size={34} /><div className="who" style={{ minWidth: 0 }}><b className="trunc" style={{ display: 'block' }}>{d.companyName}</b><span>{[d.role || d.title || '—', d.type, d.location, d.roles?.length ? `${d.roles.length} roles` : ''].filter(Boolean).join(' · ')}</span></div></div></td>
          <td className="num nowrap">{d.ctc ? lpa(d.ctc) : <span className="muted">{d.ctcText || d.stipend || '—'}</span>}</td>
          <td className="nowrap">{d.deadline ? <><div>{fmtDeadline(d.deadline, { short: true })}</div>{d.status === 'Open' && <div style={{ marginTop: 3 }}><Countdown deadline={d.deadline} /></div>}</> : '—'}</td>
          <td className="nowrap">{d.driveDate ? fmtShort(d.driveDate) : '—'}</td>
          <td className="num">{c.eligible}</td><td className="num"><b>{c.applied}</b></td><td className="num">{c.shortlisted}</td><td className="num">{c.selected ? <Chip tone="ok">{c.selected}</Chip> : 0}</td>
          <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Chip tone={DS_TONE[d.status]}>{d.status}</Chip>{(d.form?.formUrl || d.form?.formTitle) && <span className={`form-dot ${d.form.enabled === false ? 'off' : ''}`} title={`Google Form${d.form.enabled === false ? ' (switched off)' : ''}: ${d.form.formTitle || ''}`}><Icon n="form" size={13} /></span>}</div></td>
        </tr>;
      })}</tbody></table></div>{pg.bar}</>
      : <Empty title={st.drives.length ? 'No opportunities match' : 'No opportunities yet'} action={st.canWrite && !st.drives.length && <button className="btn primary" onClick={() => setEditing({})}><Icon n="plus" />New opportunity</button>}>{st.drives.length ? 'Try another filter.' : 'Add the first company drive. Set who is eligible, then publish it so students can apply.'}</Empty>}
    </div>
    {importing && <ImportDrives onClose={() => setImporting(false)} />}
    {editing && <DriveEditor drive={editing.id ? editing : null} startWithJD={!!editing.__jd} onClose={() => setEditing(null)} onSaved={(d) => { setEditing(null); nav(`/staff/opportunities/${d.id}`); }} />}
  </>;
}

function ImportDrives({ onClose }) {
  const st = useStore(); const toast = useToast();
  const [rows, setRows] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; try { setRows(parseEntity(await readAny(f), 'drives')); setName(f.name); } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); } };
  const go = async () => { setBusy(true); try { const r = await runWorkbookImport({ drives: rows }); await st.reload(); toast(`${r.drives} opportunities imported (${r.companies} new companies)`); onClose(); } catch (x) { toast(x.message, { bad: true }); } finally { setBusy(false); } };
  return <Modal title="Import opportunities" sub="Excel (a sheet named Drives, or the first sheet) or JSON. Columns: Company, Role, Type, Status, CTC (LPA), Location, Received, Apply by, Drive date, Openings, Rounds, Description, HR name/email/phone. Matching company + role updates the existing opportunity." size="wide" onClose={onClose}
    footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!rows?.length || busy} onClick={go}>{busy ? 'Importing…' : `Import ${rows?.length || 0}`}</button></>}>
    <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={onFile} />
    {rows && <div className="card mt" style={{ maxHeight: 300, overflow: 'auto' }}><table className="tbl"><thead><tr><th>Company</th><th>Role</th><th>Status</th><th>Apply by</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r.companyName}</td><td>{r.role}</td><td>{r.status}</td><td>{r.deadline}</td></tr>)}</tbody></table></div>}
    {rows && !rows.length && <div className="note warn mt">No rows with a Company column were found in {name}.</div>}
  </Modal>;
}
