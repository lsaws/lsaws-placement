import { Fragment, useMemo, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Empty, Modal, Field, Seg, SearchBox, ExportMenu, useSort, sortRows, usePager, useSelection, useToast, confirm, useDebounced, QuickCards, SortMenu, Person } from '../ui.jsx';

const STATUS_DOT = { Placed: '#16a34a', Unplaced: '#a1a1aa', 'Opted out': '#d97706', 'Higher studies': '#2563eb', Debarred: '#dc2626' };
import { EligibilityFields, matches } from '../components/Eligibility.jsx';
import { FIELDS, FIELD, fullName } from '../../shared/fields.js';
import { PLACEMENT_STATUS, ACTIVE_OFFER } from '../../shared/stages.js';
import { describeEligibility } from '../../shared/eligibility.js';
import { programmesOf, departmentsOf } from '../../shared/structure.js';
import { post } from '../lib/api.js';
import { pct, todayISO, copy } from '../lib/format.js';
import { downloadXlsx, downloadJson } from '../lib/sheets.js';
import ImportStudents from './ImportStudents.jsx';
import { ProfileForm } from '../components/ProfileForm.jsx';

export const STATUS_TONE = { Unplaced: 'warn', Placed: 'ok', 'Opted out': '', 'Higher studies': 'info', Debarred: 'bad' };
const DEFAULT_COLS = ['course', 'department', 'spec1', 'mobile', 'ugPct', 'pgPct'];
const COL_KEY = 'lsp.students.cols';

export function studentExportRows(students, ctx, { hideSensitive } = {}) {
  const fs = FIELDS.filter((f) => !(hideSensitive && f.sensitive));
  const head = [...fs.map((f) => f.label), 'Placement status', 'Applications', 'Active offers', 'Best offer (LPA)', 'Offer companies', 'Profile locked', 'Verified', 'Signed in at least once'];
  const rows = students.map((s) => {
    const offers = (ctx.offersByStudent.get(s.id) || []).filter((o) => ACTIVE_OFFER.includes(o.status));
    const best = Math.max(0, ...offers.map((o) => +o.ctc || 0));
    return [...fs.map((f) => s[f.key] ?? ''), s.placementStatus || 'Unplaced', (ctx.appsByStudent.get(s.id) || []).length, offers.length, best || '', offers.map((o) => o.company).join(', '), s.locked ? 'Yes' : 'No', s.verified ? 'Yes' : 'No', (ctx.accounts[s.id]?.password || ctx.accounts[s.id]?.lastLogin) ? 'Yes' : 'No'];
  });
  return [head, ...rows];
}
export function studentExportJson(students, ctx, { hideSensitive } = {}) {
  return students.map((s) => {
    const o = { id: s.id };
    for (const f of FIELDS) if (!(hideSensitive && f.sensitive)) o[f.key] = s[f.key] ?? '';
    return { ...o, placementStatus: s.placementStatus || 'Unplaced', locked: !!s.locked, verified: !!s.verified, applications: (ctx.appsByStudent.get(s.id) || []).length, offers: (ctx.offersByStudent.get(s.id) || []).filter((x) => ACTIVE_OFFER.includes(x.status)).map((x) => ({ company: x.company, role: x.role, ctc: x.ctc, status: x.status })) };
  });
}

export default function Students() {
  const st = useStore();
  const { students, settings, accounts, canWrite, isAdmin, appsByStudent, offersByStudent, activeOfferCount, drives } = st;
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [status, setStatus] = useState('');
  const [prog, setProg] = useState('');
  const [dept, setDept] = useState('');
  const [f, setF] = useState({});
  const [showF, setShowF] = useState(false);
  const [cols, setCols] = useState(() => { try { return JSON.parse(localStorage.getItem(COL_KEY)) || DEFAULT_COLS; } catch { return DEFAULT_COLS; } });
  const [showCols, setShowCols] = useState(false);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toDrive, setToDrive] = useState(false);
  const [setBatch, setSetBatch] = useState(false);
  const sel = useSelection();
  const [sort, th, setSort] = useSort({ key: 'name', dir: 'asc' });
  const structure = settings.structure;
  const progs = useMemo(() => [...new Set([...programmesOf(structure, st.scopeBatch), ...students.map((s) => s.course).filter(Boolean)])], [structure, st.scopeBatch, students]);
  const depts = useMemo(() => prog ? [...new Set([...departmentsOf(structure, st.scopeBatch, prog), ...students.filter((s) => s.course === prog).map((s) => s.department).filter(Boolean)])] : [], [structure, st.scopeBatch, prog, students]);

  const list = useMemo(() => {
    const crit = { ...f, q: dq, status: status ? [status] : f.status };
    const l = students.filter((s) => (!prog || s.course === prog) && (!dept || s.department === dept) && matches(s, crit, { offers: activeOfferCount(s.id), account: !!(accounts[s.id]?.password || accounts[s.id]?.lastLogin) }));
    return sortRows(l, sort, { name: (s) => fullName(s).toLowerCase(), added: (s) => s.created || '', apps: (s) => (appsByStudent.get(s.id) || []).length, ...Object.fromEntries(FIELDS.map((x) => [x.key, (s) => (['pct', 'number', 'year'].includes(x.type) ? (s[x.key] === '' || s[x.key] == null ? '' : +s[x.key]) : s[x.key])])) });
  }, [students, f, dq, status, prog, dept, sort, accounts, appsByStudent, activeOfferCount]);
  const pg = usePager(list, 100);
  const counts = useMemo(() => { const c = { '': students.length }; students.forEach((s) => { const k = s.placementStatus || 'Unplaced'; c[k] = (c[k] || 0) + 1; }); return c; }, [students]);
  const fCount = Object.entries(f).filter(([k, v]) => k !== 'elig' && v && (!Array.isArray(v) || v.length)).length + (f.elig ? describeEligibility({ ...f.elig, placedPolicy: 'allow' }).length - 1 : 0);
  const saveCols = (c) => { setCols(c); localStorage.setItem(COL_KEY, JSON.stringify(c)); };
  const hideSensitive = st.me.role === 'viewer';

  const bulk = async (body, msg) => {
    try { const r = await post('students/bulk', { ids: sel.ids(), ...body }); if (r.deleted) st.remove('students', r.deleted); else st.merge('students', r.students); toast(msg || 'Updated'); sel.clear(); } catch (e) { toast(e.message, { bad: true }); }
  };
  const label = st.scopeBatch ? `batch-${st.scopeBatch}` : 'all';
  const exportX = (rows, tag) => downloadXlsx(`${settings.shortName}-students-${label}-${tag}-${todayISO()}.xlsx`, [{ name: 'Students', rows: studentExportRows(rows, st, { hideSensitive }) }]);
  const exportJ = (rows, tag) => downloadJson(`${settings.shortName}-students-${label}-${tag}-${todayISO()}.json`, { exportedAt: new Date().toISOString(), count: rows.length, students: studentExportJson(rows, st, { hideSensitive }) });
  const selected = () => students.filter((s) => sel.has(s.id));
  const pageIds = pg.items.map((s) => s.id);
  const allOn = pageIds.length > 0 && pageIds.every((id) => sel.has(id));
  const numCls = (k) => (['pct', 'number'].includes(FIELD[k]?.type) ? 'num' : '');

  return <>
    <PageHead title="Students" sub={`${students.length} students${st.scopeBatch ? ` in batch ${st.scopeBatch}` : ' across all batches'}. Click a row for the full profile, applications and offers.`}>
      <ExportMenu onExcel={() => exportX(list, 'filtered')} onJson={() => exportJ(list, 'filtered')} />
      {canWrite && <button className="btn" onClick={() => setImporting(true)}><Icon n="up" />Import</button>}
      {canWrite && <button className="btn primary" onClick={() => setAdding(true)}><Icon n="plus" />Add student</button>}
    </PageHead>
    <QuickCards items={[{ k: '', l: 'All students', n: counts[''] }, ...PLACEMENT_STATUS.filter((x) => counts[x]).map((x) => ({ k: x, l: x, n: counts[x], dot: STATUS_DOT[x] }))]} value={status} onChange={(v) => { setStatus(status === v ? '' : v); pg.reset(); }} />
    <div className="toolbar">
      <SearchBox value={q} onChange={(v) => { setQ(v); pg.reset(); }} placeholder="Search name, register no., email, mobile, skills…" style={{ flex: '1 1 260px', maxWidth: 380 }} />
      <select className="select" style={{ width: 'auto' }} value={prog} onChange={(e) => { setProg(e.target.value); setDept(''); pg.reset(); }} aria-label="Programme"><option value="">All programmes</option>{progs.map((p) => <option key={p}>{p}</option>)}</select>
      {depts.length > 1 && <select className="select" style={{ width: 'auto' }} value={dept} onChange={(e) => { setDept(e.target.value); pg.reset(); }} aria-label="Department"><option value="">All departments</option>{depts.map((p) => <option key={p}>{p}</option>)}</select>}
      <button className={`btn ${fCount ? 'primary' : 'dashed'}`} onClick={() => setShowF(true)}><Icon n={fCount ? 'filter' : 'plus'} />{fCount ? `Filters (${fCount})` : 'Marks, major, profile…'}</button>
      {(fCount > 0 || prog || q || status) && <button className="btn ghost" onClick={() => { setF({}); setProg(''); setDept(''); setQ(''); setStatus(''); }}>Clear</button>}
      <SortMenu sort={sort} onChange={setSort} options={[{ k: 'name', dir: 'asc', l: 'Name A–Z' }, { k: 'added', dir: 'desc', l: 'Newest added' }, { k: 'regNo', dir: 'asc', l: 'Register number' }, { k: 'ugPct', dir: 'desc', l: 'Highest UG %' }, { k: 'pgPct', dir: 'desc', l: 'Highest current %' }, { k: 'apps', dir: 'desc', l: 'Most applications' }]} />
      <button className="btn ghost right" onClick={() => setShowCols(true)}><Icon n="columns" />Columns</button>
    </div>
    <div className="row wrap mb8">
      {fCount > 0 && f.elig && describeEligibility({ ...f.elig, placedPolicy: 'allow' }).slice(0, -1).map((x) => <Chip key={x} tone="brand">{x}</Chip>)}
      <span className="small muted right">{list.length} shown</span>
    </div>

    <div className="card fill">
      {list.length ? <><div className="tbl-wrap"><table className={`tbl ${canWrite ? 'has-chk' : ''}`}>
        <thead><tr>
          {canWrite && <th className="chk sc0"><input type="checkbox" aria-label="Select page" checked={allOn} onChange={(e) => sel.setAll(pageIds, e.target.checked)} /></th>}
          <Fragment>{(() => { const h = th('Student', 'name', 'sc1'); return h; })()}</Fragment>
          {cols.map((c) => FIELD[c] && <Fragment key={c}>{th(FIELD[c].label, c, numCls(c))}</Fragment>)}
          {th('Applied', 'apps', 'num')}{th('Status', 'placementStatus')}<th>Profile</th>
        </tr></thead>
        <tbody>{pg.items.map((s) => {
          const offers = (offersByStudent.get(s.id) || []).filter((o) => ACTIVE_OFFER.includes(o.status));
          return <tr key={s.id} className={`click ${sel.has(s.id) ? 'sel' : ''}`} onClick={() => st.openStudent(s.id)}>
            {canWrite && <td className="chk sc0" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Select" checked={sel.has(s.id)} onChange={() => sel.toggle(s.id)} /></td>}
            <td className="sc1" style={{ minWidth: 230, maxWidth: 280 }}><Person name={fullName(s)} sub={`${s.regNo}${st.scopeBatch ? '' : s.batch ? ` · ${s.batch}` : ''}`} /></td>
            {cols.map((c) => FIELD[c] && <td key={c} className={numCls(c) || 'nowrap'}>{FIELD[c].type === 'pct' ? pct(s[c]) : FIELD[c].type === 'url' ? (s[c] ? <a href={s[c]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Open</a> : '—') : (s[c] === '' || s[c] == null ? '—' : String(s[c]))}</td>)}
            <td className="num">{(appsByStudent.get(s.id) || []).length}</td>
            <td className="nowrap"><Chip tone={STATUS_TONE[s.placementStatus || 'Unplaced']}>{s.placementStatus || 'Unplaced'}</Chip>{offers.length > 0 && <div className="xs muted trunc" style={{ maxWidth: 160, marginTop: 3 }}>{offers.map((o) => o.company).join(', ')}</div>}</td>
            <td className="nowrap">{s.locked ? <span title="Locked: student cannot edit"><Icon n="lock" size={14} /></span> : <span className="muted" title="Student can edit"><Icon n="unlock" size={14} /></span>}{s.verified && <> <Chip tone="ok">Verified</Chip></>}{!(accounts[s.id]?.password || accounts[s.id]?.lastLogin) && <span className="xs muted" style={{ marginLeft: 6 }} title="Has not signed in yet (no password set and no Google sign-in)">never signed in</span>}</td>
          </tr>;
        })}</tbody>
      </table></div>{pg.bar}</>
        : students.length ? <Empty title="No students match" action={<button className="btn" onClick={() => { setF({}); setQ(''); setStatus(''); setProg(''); }}>Clear search and filters</button>}>Try fewer filters.</Empty>
          : <Empty title={st.scopeBatch ? `No students in batch ${st.scopeBatch}` : 'No students yet'} action={canWrite && <button className="btn primary" onClick={() => setImporting(true)}><Icon n="up" />Import students</button>}>Import the master data (Excel or JSON), add students one by one, or switch the batch at the top of the sidebar.</Empty>}
    </div>

    {sel.size > 0 && <div className="bulkbar">
      <b>{sel.size} selected</b>
      {canWrite && <><button className="btn sm" onClick={() => bulk({ locked: true }, 'Profiles locked')}><Icon n="lock" />Lock</button>
        <button className="btn sm" onClick={() => bulk({ locked: false }, 'Profiles unlocked')}><Icon n="unlock" />Unlock</button>
        <button className="btn sm" onClick={() => bulk({ verified: true }, 'Marked verified')}><Icon n="check" />Verified</button>
        <select className="select sm" value="" onChange={(e) => e.target.value && bulk({ placementStatus: e.target.value }, `Status set to ${e.target.value}`)} aria-label="Set status"><option value="">Set status…</option>{PLACEMENT_STATUS.map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn sm" onClick={() => setSetBatch(true)}>Set batch</button>
        <button className="btn sm" onClick={() => setToDrive(true)}><Icon n="brief" />Add to opportunity</button></>}
      <button className="btn sm" onClick={() => { const em = selected().map((s) => s.email).filter(Boolean); if (!em.length) return toast('No emails on these students', { bad: true }); window.location.href = `mailto:?bcc=${encodeURIComponent(em.join(','))}`; }}><Icon n="mail" />Email (BCC)</button>
      <button className="btn sm" onClick={() => { const t = selected().map((s) => `${fullName(s)}\t${s.regNo}\t${s.mobile || ''}\t${s.email || ''}`).join('\n'); copy(t); toast(`${sel.size} contacts copied`); }}><Icon n="copy" />Copy contacts</button>
      <ExportMenu label="Export" onExcel={() => exportX(selected(), 'selected')} onJson={() => exportJ(selected(), 'selected')} />
      {isAdmin && <button className="btn sm" onClick={async () => { if (await confirm({ title: `Delete ${sel.size} students?`, body: 'Their applications, offers and login are deleted too. This cannot be undone.', danger: true, ok: 'Delete', typeToConfirm: 'DELETE' })) bulk({ delete: true }, 'Students deleted'); }}><Icon n="trash" />Delete</button>}
      <button className="btn sm right" onClick={sel.clear}>Clear</button>
    </div>}

    {showF && <FilterModal value={f} batches={st.batchesAll} structure={structure} onClose={() => setShowF(false)} onApply={(v) => { setF(v); pg.reset(); setShowF(false); }} preview={(v) => students.filter((s) => (!prog || s.course === prog) && matches(s, { ...v, q: dq, status: status ? [status] : v.status }, { offers: activeOfferCount(s.id), account: !!(accounts[s.id]?.password || accounts[s.id]?.lastLogin) })).length} />}
    {showCols && <Modal title="Table columns" sub="Pick what to show next to the student name. Saved on this browser." onClose={() => setShowCols(false)} size="wide" footer={<><button className="btn" onClick={() => saveCols(DEFAULT_COLS)}>Reset</button><button className="btn primary" onClick={() => setShowCols(false)}>Done</button></>}>
      <div className="form-grid">{FIELDS.filter((x) => !x.sensitive && !['firstName', 'lastName', 'regNo'].includes(x.key)).map((x) => <label key={x.key} className="check"><input type="checkbox" checked={cols.includes(x.key)} onChange={(e) => saveCols(e.target.checked ? FIELDS.map((y) => y.key).filter((k) => k === x.key || cols.includes(k)) : cols.filter((c) => c !== x.key))} />{x.label}</label>)}</div>
    </Modal>}
    {adding && <AddStudent onClose={() => setAdding(false)} onCreated={(s) => { setAdding(false); st.openStudent(s.id); }} />}
    {importing && <ImportStudents onClose={() => setImporting(false)} />}
    {toDrive && <AddToDrive ids={sel.ids()} drives={drives} onClose={() => setToDrive(false)} onDone={() => { setToDrive(false); sel.clear(); }} />}
    {setBatch && <Modal title={`Set batch for ${sel.size} students`} onClose={() => setSetBatch(false)}><div className="col">{st.batchesAll.map((b) => <button key={b} className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => { setSetBatch(false); bulk({ batch: b }, `Moved to batch ${b}`); }}>Batch {b}</button>)}{!st.batchesAll.length && <p className="muted">Add batches in Batches & programmes first.</p>}</div></Modal>}
  </>;
}

function FilterModal({ value, onClose, onApply, preview, batches, structure }) {
  const [v, setV] = useState(value);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const n = preview(v);
  return <Modal title="Filter students" sub="Find students who meet a company’s criteria, or narrow the register." size="wide" onClose={onClose} footer={<><span className="small muted grow">{n} students match</span><button className="btn" onClick={() => setV({})}>Reset</button><button className="btn primary" onClick={() => onApply(v)}>Show {n} students</button></>}>
    <EligibilityFields mode="filter" value={v.elig} batches={batches} structure={structure} onChange={(e) => setV({ ...v, elig: e })} />
    <div className="form-grid mt">
      <Field label="Profile lock"><select className="select" value={v.locked || ''} onChange={set('locked')}><option value="">Any</option><option value="yes">Locked</option><option value="no">Unlocked</option></select></Field>
      <Field label="Verification"><select className="select" value={v.verified || ''} onChange={set('verified')}><option value="">Any</option><option value="yes">Verified</option><option value="no">Not verified</option></select></Field>
      <Field label="Resume link"><select className="select" value={v.resume || ''} onChange={set('resume')}><option value="">Any</option><option value="yes">On file</option><option value="no">Missing</option></select></Field>
      <Field label="Account"><select className="select" value={v.account || ''} onChange={set('account')}><option value="">Any</option><option value="yes">Signed in at least once</option><option value="no">Never signed in</option></select></Field>
      <Field label="Relocation"><select className="select" value={v.relocate || ''} onChange={set('relocate')}><option value="">Any</option><option value="yes">Ready to relocate</option></select></Field>
    </div>
  </Modal>;
}

function AddStudent({ onClose, onCreated }) {
  const st = useStore(); const toast = useToast();
  const [v, setV] = useState({ batch: st.scopeBatch || st.settings.currentBatch });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const r = await post('students', v); st.merge('students', [r.student]); toast('Student added'); onCreated(r.student); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  return <Modal title="Add student" sub="Only the register number is needed to save. The student can complete the rest after signing in." size="xwide" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !v.regNo} onClick={save}>Add student</button></>}>
    <ProfileForm value={v} onChange={setV} structure={st.settings.structure} />
  </Modal>;
}

function AddToDrive({ ids, drives, onClose, onDone }) {
  const st = useStore(); const toast = useToast();
  const [d, setD] = useState('');
  const live = drives.filter((x) => !['Cancelled', 'Completed'].includes(x.status));
  const go = async () => {
    try {
      const r = await post(`drives/${d}/applicants`, { studentIds: ids, stage: 'Profile Submitted' });
      st.merge('apps', r.added); if (r.offers) st.replace('offers', r.offers);
      toast(`${r.added.length} added as candidates`); onDone();
    } catch (e) { toast(e.message, { bad: true }); }
  };
  return <Modal title={`Add ${ids.length} students to an opportunity`} sub="They are added as candidates with stage “Profile Submitted”, whatever the eligibility rules say." onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!d} onClick={go}>Add candidates</button></>}>
    <Field label="Opportunity"><select className="select" value={d} onChange={(e) => setD(e.target.value)}><option value="">Choose…</option>{live.map((x) => <option key={x.id} value={x.id}>{x.companyName} — {x.role || x.title} ({x.status})</option>)}</select></Field>
  </Modal>;
}
