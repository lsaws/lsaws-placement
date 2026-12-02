import { Fragment, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from './StaffApp.jsx';
import { Icon, Chip, Empty, Tabs, Seg, SearchBox, Rail, StageChip, Track, Modal, Field, Menu, CompanyLogo, useSort, sortRows, usePager, useSelection, useToast, confirm, useDebounced, SortMenu, Stat, Person, stageTone, Countdown } from '../ui.jsx';
import { stageList, isClosed, reachedOffer, CLOSED_OUTCOMES, ACTIVE_OFFER } from '../../shared/stages.js';
import { checkEligibility, describeEligibility } from '../../shared/eligibility.js';
import { FIELDS, FIELD, fullName, mapHeaders, normReg, normEmail, last10, splitName, titleCase } from '../../shared/fields.js';
import { post, patch, del } from '../lib/api.js';
import { fmtDate, fmtShort, fmtDT, lpa, pct, headerIndex, todayISO } from '../lib/format.js';
import { downloadXlsx, downloadJson, readSheets, readAny } from '../lib/sheets.js';
import { JDView } from '../components/JobDescription.jsx';
import FormIntake from './FormIntake.jsx';
import { hasRoles, roleName, ROLE_QUESTION } from '../../shared/roles.js';
import { sameQuestion } from '../../shared/formspec.js';
import ShareKit from './ShareKit.jsx';
import PublishPreview, { emailAfterPublish } from './PublishPreview.jsx';
import { DS_TONE, driveCounts } from './Drives.jsx';
import DriveEditor from './DriveEditor.jsx';
import StudentDrawer from './StudentDrawer.jsx';
import { EligibilityFields, matches } from '../components/Eligibility.jsx';
import { dateToYMD, fmtDeadline, isPast, todayIST, hasTime } from '../../shared/time.js';
// next day at the same time, but never earlier than tomorrow (IST)
const extendDay = (v) => { const base = String(v).slice(0, 10) < todayIST() ? todayIST() : String(v).slice(0, 10); const t = new Date(Date.parse(base + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10); return hasTime(v) ? `${t}${String(v).slice(10)}` : t; };

export const SOURCE_LABEL = { student: 'Portal', form: 'Google Form', team: 'Added by team', import: 'Imported' };
const SOURCE_TEXT = { student: 'by the student on the portal', form: 'through the Google Form', team: 'added by the team', import: 'imported' };
const TOP = { cand: 'cand', elig: 'cand', import: 'cand', board: 'rounds', results: 'rounds', form: 'form', about: 'about' };
// Eligibility of one candidate right now, from the master record (offers from this same opportunity don't count against them).
export function candElig(st, d, a, s) {
  const mine = st.offersByStudent.get(s.id) || [];
  const others = mine.filter((o) => ACTIVE_OFFER.includes(o.status) && o.driveId !== d.id).length;
  const own = mine.some((o) => o.driveId === d.id);
  const stu = { ...s, resumeUrl: a.resumeUrl || s.resumeUrl, placementStatus: s.placementStatus === 'Placed' && own && !others ? 'Unplaced' : s.placementStatus };
  return checkEligibility(stu, d.eligibility, { offers: others, drive: d });
}
export const appFlags = (a, el) => [a.form?.late && 'Late', (el ? !el.ok : a.form?.ineligible?.length) && 'Not eligible', a.form?.roleText && 'Role not recognised'].filter(Boolean);
const flagWhy = (x, a, el) => (x === 'Not eligible' ? ((el ? el.reasons : a.form?.ineligible) || []).join('; ') : x === 'Late' ? 'Submitted after the deadline or after applications closed' : `Role answer not recognised: ${a.form?.roleText || ''}`);
// Split a candidate's answers into the company's own questions and the profile details typed in the form.
export function splitAnswers(d, answers) {
  const keys = Object.keys(answers || {});
  const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const qOf = (k) => (d.questions || []).find((x) => x.id === k || norm(x.label) === norm(k) || sameQuestion(x.label, k));
  const { map } = mapHeaders(keys.filter((k) => !qOf(k) && !ROLE_QUESTION.test(k)));
  const own = [], typed = [];
  for (const k of keys) {
    const q = qOf(k);
    if (!q && (map[k] || /^declaration$/i.test(k))) typed.push({ q: k, v: answers[k], key: map[k] || '' });
    else own.push({ q: q?.label || k, v: answers[k], key: k });
  }
  return { own, typed };
}
// Compare a value typed in a form with the college record: 'same', 'close' (rounding, spelling, short forms) or 'diff'.
const ALIAS = { hr: 'humanresources', hrm: 'humanresources', scm: 'scmoperations', ops: 'operations', ba: 'businessanalytics', fin: 'finance', mkt: 'marketing', bangalore: 'bengaluru', banglore: 'bengaluru' };
const ymd = (v) => { const t = String(v ?? '').trim(); let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; m = t.match(/^(\d{1,2})[/.\\-](\d{1,2})[/.\\-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const lev = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 3; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
export function compareTyped(a, b) {
  const x = String(a ?? '').trim(), y = String(b ?? '').trim();
  if (!x || !y) return 'same';
  if (ymd(x) && ymd(y)) return ymd(x) === ymd(y) ? 'same' : 'diff';
  const nx = parseFloat(x.replace(/%/g, '')), ny = parseFloat(y.replace(/%/g, ''));
  if (/^[\d.]+\s*%?$/.test(x) && /^[\d.]+\s*%?$/.test(y)) { const g = Math.abs(nx - ny); return g < 0.01 ? 'same' : g <= 1 ? 'close' : 'diff'; }
  const k = (v) => { const t = v.toLowerCase().replace(/[^a-z0-9]/g, ''); return ALIAS[t] || t; };
  const p = k(x), q = k(y);
  if (p === q) return 'same';
  if ((p.length > 2 && q.startsWith(p)) || (q.length > 2 && p.startsWith(q)) || lev(p, q) <= 2) return 'close';
  return 'diff';
}
const rolesText = (d, a) => (a.roles || []).map((x) => roleName(d, x)).filter(Boolean).join(' › ');

export default function DriveDetail() {
  const { id } = useParams();
  const st = useStore(); const toast = useToast(); const nav = useNavigate();
  const d = st.dById.get(id);
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab') || 'cand');
  const [edit, setEdit] = useState(false);
  const [student, setStudent] = useState(null);
  const [share, setShare] = useState(false);
  const [pub, setPub] = useState('');
  const apps = st.appsByDrive.get(id) || [];
  const c = useMemo(() => (d ? driveCounts(d, apps, st.students, st.activeOfferCount) : null), [d, apps, st.students, st.activeOfferCount]);
  if (!d) return <Empty title="Opportunity not found" action={<button className="btn" onClick={() => nav('/staff/opportunities')}>Back to opportunities</button>} />;
  const W = st.canWrite;

  const setStatus = async (status) => { try { const r = await patch(`drives/${id}`, { status }); st.merge('drives', [r.drive]); toast(status === 'Open' ? 'Published — eligible students can apply now' : `Status: ${status}`); return true; } catch (e) { toast(e.message, { bad: true }); return false; } };
  const duplicate = async () => { try { const { id: _i, created, publishedAt, updated, ...rest } = d; const r = await post('drives', { ...rest, status: 'Draft', role: (d.role || '') + ' (copy)' }); st.merge('drives', [r.drive]); nav(`/staff/opportunities/${r.drive.id}`); toast('Copied as a draft'); } catch (e) { toast(e.message, { bad: true }); } };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this opportunity?', body: `${apps.length} applications are deleted with it. Offers that were created automatically are removed too.`, danger: true, ok: 'Delete', typeToConfirm: d.companyName }))) return;
    try { await del(`drives/${id}`); st.remove('drives', [id]); st.remove('apps', apps.map((a) => a.id)); st.reload(); nav('/staff/opportunities'); toast('Opportunity deleted'); } catch (e) { toast(e.message, { bad: true }); }
  };

  return <>
    <div className="ph dhead">
      <div className="row" style={{ gap: 16, alignItems: 'flex-start', minWidth: 0 }}>
        <CompanyLogo company={st.companyOf(d)} name={d.companyName} size={54} />
        <div style={{ minWidth: 0 }}>
          <div className="pre">{[d.type, d.location, d.ctc ? lpa(d.ctc) : d.ctcText].filter(Boolean).join(' · ') || 'Opportunity'}</div>
          <div className="row wrap" style={{ gap: 10 }}><h1>{d.role || d.title || d.companyName}</h1><Chip tone={DS_TONE[d.status]}>{d.status}</Chip></div>
          <p className="row wrap" style={{ gap: 8 }}><span>{d.companyName}{d.deadline ? ` · apply by ${fmtDeadline(d.deadline)} IST` : ''}{d.driveDate ? ` · drive on ${fmtDate(d.driveDate)}` : ''}</span>{d.status === 'Open' && d.deadline && <Countdown deadline={d.deadline} />}{(d.form?.formUrl || d.form?.formTitle) && <button className={`form-pill ${d.form.enabled === false ? 'off' : ''}`} onClick={() => setTab('form')} title={d.form.formTitle}><Icon n="form" size={13} />Google Form {d.form.enabled === false ? 'switched off' : d.form.connectedAt ? 'connected' : 'waiting'}</button>}</p>
        </div>
      </div>
      {W && <div className="acts">
        {d.status === 'Draft' && <button className="btn primary" onClick={() => setPub('publish')}><Icon n="send" />Publish to students</button>}
        {d.status === 'Open' && <button className="btn" onClick={() => setStatus('Applications closed')}>Close applications</button>}
        {d.status === 'Applications closed' && <button className="btn" onClick={() => setStatus('In progress')}>Mark in progress</button>}
        {['In progress', 'Applications closed'].includes(d.status) && <button className="btn" onClick={() => setStatus('Completed')}>Mark completed</button>}
        <button className="btn" onClick={() => setShare(true)}><Icon n="send" />Share</button>
        <button className="btn" onClick={() => setEdit(true)}><Icon n="edit" />Edit</button>
        <Menu items={[
          d.status !== 'Open' && d.status !== 'Draft' && { label: 'Reopen applications', icon: 'unlock', fn: () => setPub('publish') },
          d.status === 'Open' && { label: 'Email eligible students…', icon: 'mail', fn: () => setPub('email') },
          d.status === 'Open' && { label: 'Remind those who haven’t applied…', icon: 'bell', fn: () => setPub('remind') },
          { label: 'Duplicate as draft', icon: 'copy', fn: duplicate },
          d.status !== 'Cancelled' && { label: 'Cancel drive', icon: 'x', fn: () => setStatus('Cancelled') },
          st.isAdmin && { label: 'Delete opportunity', icon: 'trash', danger: true, fn: remove },
        ]} />
      </div>}
    </div>
    <div className="stats">
      <Stat icon="users" v={c.eligible} l="eligible students" />
      <Stat icon="send" tone="info" v={c.applied} l="applied" s={`${c.eligible ? Math.round((c.applied / c.eligible) * 100) : 0}% of eligible`} />
      <Stat icon="filter" tone="warn" v={c.shortlisted} l="shortlisted" />
      <Stat icon="refresh" tone="purple" v={c.inProcess} l="still in process" />
      <Stat icon="award" tone="ok" v={c.selected} l="selected" s={d.openings ? `${d.openings} openings` : ''} />
    </div>
    {d.status === 'Open' && d.deadline && isPast(d.deadline) && st.canWrite && <div className="note warn mb row wrap"><span className="grow">The deadline ({fmtDeadline(d.deadline)} IST) has passed: students can no longer apply, but this opportunity still says Open.</span>
      <button className="btn sm" onClick={async () => { try { const r = await patch(`drives/${d.id}`, { deadline: extendDay(d.deadline) }); st.merge('drives', [r.drive]); toast(`Deadline moved to ${fmtDeadline(r.drive.deadline)}`); } catch (e) { toast(e.message, { bad: true }); } }}>Extend by a day</button>
      <button className="btn sm primary" onClick={() => setStatus('Applications closed')}>Close applications</button></div>}
    {d.mailWaiting?.length > 0 && st.canWrite && <div className="note warn mb row wrap"><span className="grow">{d.mailWaiting.length} students did not get the email yet (Google's daily sending limit).</span><button className="btn sm" onClick={async () => { try { const r = await post(`drives/${d.id}/notify-rest`); st.merge('drives', [r.drive]); toast(r.message); } catch (e) { toast(e.message, { bad: true }); } }}>Send the rest now</button></div>}
    <section className="tabcard">
    <Tabs value={TOP[tab] || 'cand'} onChange={(k) => setTab(k === 'rounds' ? 'board' : k)} tabs={[{ k: 'cand', l: 'Candidates', n: apps.length }, { k: 'rounds', l: 'Rounds', n: stageList(d).length }, { k: 'form', l: 'Google Form', n: (st.intake || []).filter((x) => x.driveId === d.id).length || null }, { k: 'about', l: 'Details' }]} />
    {TOP[tab] === 'cand' && <div className="subnav"><Seg items={[{ k: 'cand', l: 'Applied', n: apps.length }, { k: 'elig', l: 'Eligible, not applied' }, W && { k: 'import', l: 'Import responses' }].filter(Boolean)} value={tab} onChange={setTab} /></div>}
    {TOP[tab] === 'rounds' && <div className="subnav"><Seg items={[{ k: 'board', l: 'Board' }, W && { k: 'results', l: 'Update round results' }].filter(Boolean)} value={tab} onChange={setTab} /></div>}
    <div className="tabbody">
    {tab === 'cand' && <Candidates d={d} apps={apps} onStudent={setStudent} />}
    {tab === 'board' && <Board d={d} apps={apps} onStudent={setStudent} />}
    {tab === 'elig' && <EligibleList d={d} apps={apps} onStudent={setStudent} />}
    {tab === 'results' && <RoundResults d={d} apps={apps} onDone={() => setTab('cand')} />}
    {tab === 'import' && <ImportResponses d={d} onDone={() => setTab('cand')} />}
    {tab === 'form' && <FormIntake d={d} onStudent={setStudent} />}
    {tab === 'about' && <About d={d} />}
    </div>
    </section>
    {share && <ShareKit d={d} onClose={() => setShare(false)} />}
    {pub && <PublishPreview d={d} mode={pub} onClose={() => setPub('')} onConfirm={async (o) => {
      if (pub === 'publish') { const ok = await setStatus('Open'); if (!ok) return; }
      setPub(''); await emailAfterPublish(d, o, st, toast);
    }} />}
    {edit && <DriveEditor drive={d} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
    {student && <StudentDrawer id={student} onClose={() => setStudent(null)} />}
  </>;
}

async function applyBulk(st, toast, ids, body, msg) {
  try { const r = await post('apps/bulk', { ids, ...body }); if (r.removed?.length) st.remove('apps', r.removed); st.merge('apps', r.apps); st.replace('offers', r.offers); st.merge('students', r.students); toast(msg); return true; } catch (e) { toast(e.message, { bad: true }); return false; }
}

/* ---------- candidates table ---------- */
function Candidates({ d, apps, onStudent }) {
  const st = useStore(); const toast = useToast();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [stage, setStage] = useState('');
  const [src, setSrc] = useState('');
  const [roleF, setRoleF] = useState('');
  const R = hasRoles(d);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [exp, setExp] = useState(false);
  const sel = useSelection();
  const [sort, th, setSort] = useSort({ key: 'applied', dir: 'desc' });
  const stages = stageList(d);
  const W = st.canWrite;
  const rows = useMemo(() => apps.map((a) => ({ a, s: st.sById.get(a.studentId) })).filter((r) => r.s).map((r) => ({ ...r, el: candElig(st, d, r.a, r.s) })), [apps, st, d]);
  const notOk = useMemo(() => rows.filter((r) => !r.el.ok).length, [rows]);
  const counts = useMemo(() => { const m = {}; rows.forEach(({ a }) => { const k = isClosed(a.stage) ? '__closed' : a.stage; m[k] = (m[k] || 0) + 1; }); return m; }, [rows]);
  const list = useMemo(() => {
    const t = dq.toLowerCase();
    const l = rows.filter(({ a, s, el }) => (!stage || (stage === '__closed' ? isClosed(a.stage) : a.stage === stage)) && (!src || (src === '__flag' ? appFlags(a, el).length > 0 : src === '__inelig' ? !el.ok : src === '__ok' ? el.ok : (a.source || 'team') === src)) && (!roleF || (roleF === '__none' ? !a.role : roleF.startsWith('any:') ? (a.roles || []).includes(roleF.slice(4)) : a.role === roleF)) && (!t || `${fullName(s)} ${s.regNo} ${s.email} ${s.mobile}`.toLowerCase().includes(t)));
    return sortRows(l, sort, { name: (r) => fullName(r.s).toLowerCase(), stage: (r) => (isClosed(r.a.stage) ? -1 : stages.indexOf(r.a.stage)), applied: (r) => r.a.created, role: (r) => roleName(d, r.a.role).toLowerCase(), pg: (r) => (r.s.pgPct === '' ? '' : +r.s.pgPct), ug: (r) => (r.s.ugPct === '' ? '' : +r.s.ugPct), spec: (r) => r.s.spec1 });
  }, [rows, dq, stage, sort, stages, src, roleF, d]);
  const roleCount = useMemo(() => { const m = new Map(); rows.forEach(({ a }) => m.set(a.role || '', (m.get(a.role || '') || 0) + 1)); return m; }, [rows]);
  const setRole = async (a, role) => { try { const r = await patch(`apps/${a.id}`, { role }); st.merge('apps', [r.app]); toast(role ? `Now considered for ${roleName(d, role)}` : 'Role cleared'); } catch (e) { toast(e.message, { bad: true }); } };
  const pg = usePager(list, 60);
  const ids = pg.items.map((r) => r.a.id);
  const allOn = ids.length > 0 && ids.every((x) => sel.has(x));
  const setOne = async (a, stageTo) => { try { const r = await patch(`apps/${a.id}`, { stage: stageTo }); st.merge('apps', [r.app]); st.replace('offers', r.offers); st.merge('students', r.students); toast(reachedOffer(d, stageTo) ? `${stageTo}: offer recorded` : `Moved to ${stageTo}`); } catch (e) { toast(e.message, { bad: true }); } };

  return <>
    <div className="toolbar">
      <SearchBox value={q} onChange={setQ} placeholder="Search candidate…" style={{ flex: '1 1 170px', maxWidth: 240 }} />
      {Object.keys(counts).length > 1 && <div style={{ overflowX: 'auto', maxWidth: '100%' }}><Seg value={stage} onChange={setStage} items={[{ k: '', l: 'All', n: rows.length }, ...stages.filter((s) => counts[s]).map((s) => ({ k: s, l: s, n: counts[s] })), counts.__closed && { k: '__closed', l: 'Closed out', n: counts.__closed }].filter(Boolean)} /></div>}
      <select className="select" style={{ width: 'auto', maxWidth: 160 }} value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Source and eligibility"><option value="">All candidates</option><optgroup label="Applied through">{Object.entries(SOURCE_LABEL).filter(([k]) => rows.some(({ a }) => (a.source || 'team') === k)).map(([k, l]) => <option key={k} value={k}>{l} ({rows.filter(({ a }) => (a.source || 'team') === k).length})</option>)}</optgroup><optgroup label="Eligibility"><option value="__ok">Meets the rules ({rows.length - notOk})</option><option value="__inelig">Not eligible ({notOk})</option>{rows.some(({ a, el }) => appFlags(a, el).length) && <option value="__flag">Any flag (late, not eligible, role)</option>}</optgroup></select>
      {R && <select className="select" style={{ width: 'auto', maxWidth: 170 }} value={roleF} onChange={(e) => setRoleF(e.target.value)} aria-label="Role"><option value="">All roles</option><optgroup label="Being considered for">{d.roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({roleCount.get(r.id) || 0})</option>)}</optgroup>{d.roleMode === 'multi' && <optgroup label="Chose, at any preference">{d.roles.map((r) => <option key={r.id} value={`any:${r.id}`}>{r.name} ({rows.filter(({ a }) => (a.roles || []).includes(r.id)).length})</option>)}</optgroup>}{roleCount.get('') ? <option value="__none">No role yet ({roleCount.get('')})</option> : null}</select>}
      <SortMenu sort={sort} onChange={setSort} options={[{ k: 'applied', dir: 'desc', l: 'Newest applied' }, { k: 'applied', dir: 'asc', l: 'Oldest applied' }, { k: 'stage', dir: 'desc', l: 'Furthest round' }, ...(R ? [{ k: 'role', dir: 'asc', l: 'Role' }] : []), { k: 'name', dir: 'asc', l: 'Name A–Z' }, { k: 'ug', dir: 'desc', l: 'Highest UG %' }, { k: 'pg', dir: 'desc', l: 'Highest PG %' }]} />
      <span className="grow" />
      <button className="btn" onClick={() => setExp(true)}><Icon n="down" />Export for company</button>
      {W && <button className="btn primary" onClick={() => setAdding(true)}><Icon n="plus" />Add candidates</button>}
    </div>
    {notOk > 0 && src !== '__inelig' && <div className="note bad-note mb row wrap"><Icon n="alert" /><span className="grow"><b>{notOk} of {rows.length} candidates don’t meet this opportunity’s rules</b> on their college records ({describeEligibility(d.eligibility).slice(0, -1).join(', ') || 'see Details'}). Check them before sending the list to the company.</span><button className="btn sm" onClick={() => setSrc('__inelig')}>Show them</button></div>}
    <div className="card fill">{list.length ? <><div className="tbl-wrap"><table className={`tbl ${W ? 'has-chk' : ''}`}>
      <thead><tr>{W && <th className="chk sc0"><input type="checkbox" checked={allOn} onChange={(e) => sel.setAll(ids, e.target.checked)} aria-label="Select page" /></th>}{th('Candidate', 'name', 'sc1')}{R && th('Role', 'role')}{th('Specialisation', 'spec')}{th('UG', 'ug', 'num')}{th('Current %', 'pg', 'num')}{th('Applied', 'applied')}{th('Round', 'stage')}<th>Progress</th><th>Eligibility & flags</th></tr></thead>
      <tbody>{pg.items.map(({ a, s, el }) => <tr key={a.id} className={`click ${sel.has(a.id) ? 'sel' : ''} ${el.ok ? '' : 'inelig'}`} onClick={() => setOpen(a.id)}>
        {W && <td className="chk sc0" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(a.id)} onChange={() => sel.toggle(a.id)} aria-label="Select" /></td>}
        <td className="sc1" style={{ minWidth: 230 }}><Person name={fullName(s)} sub={`${s.regNo} · ${s.course || ''}`} /></td>
        {R && <td onClick={(e) => e.stopPropagation()} style={{ minWidth: 170 }}>{W ? <select className={`pill-select ${a.role ? 'role' : 'warn'}`} value={a.role || ''} onChange={(e) => setRole(a, e.target.value)} aria-label="Role">{!a.role && <option value="">Choose role…</option>}{d.roles.map((r) => <option key={r.id} value={r.id}>{(a.roles || []).includes(r.id) && (a.roles || []).length > 1 ? `${a.roles.indexOf(r.id) + 1}. ` : ''}{r.name}</option>)}</select> : <b className="small">{roleName(d, a.role) || '—'}</b>}{(a.roles || []).length > 1 && <div className="xs muted trunc" style={{ maxWidth: 200, marginTop: 3 }} title={rolesText(d, a)}>Prefers: {rolesText(d, a)}</div>}</td>}
        <td className="small">{s.spec1 || '—'}{s.spec2 ? <span className="muted"> / {s.spec2}</span> : ''}</td>
        <td className="num">{pct(s.ugPct)}</td><td className="num">{pct(s.pgPct)}</td>
        <td className="nowrap small">{fmtShort(a.created)}<div className="xs muted">{a.source === 'student' ? 'self, on portal' : a.source === 'form' ? <span style={{ color: 'var(--info)' }}>via Google Form</span> : a.source === 'import' ? 'imported' : 'by team'}</div></td>
        <td onClick={(e) => e.stopPropagation()}>{W ? <select className={`pill-select ${stageTone(d, a.stage)}`} value={a.stage} onChange={(e) => setOne(a, e.target.value)} aria-label="Round">{stages.map((x) => <option key={x}>{x}</option>)}<optgroup label="Close out">{CLOSED_OUTCOMES.map((x) => <option key={x}>{x}</option>)}</optgroup></select> : <StageChip drive={d} stage={a.stage} />}</td>
        <td><Rail drive={d} stage={a.stage} history={a.history} /></td>
        <td className="small flags-cell"><div className="row wrap" style={{ gap: 4 }}>{appFlags(a, el).map((x) => <Chip key={x} tone={x === 'Late' ? 'warn' : 'bad'} title={flagWhy(x, a, el)}>{x}</Chip>)}</div>{!el.ok && <div className="xs why">{el.reasons.join('; ')}</div>}{(a.attendance || a.remarks) ? <div className="xs muted trunc">{[a.attendance, a.remarks].filter(Boolean).join(' · ')}</div> : !appFlags(a, el).length && <span className="muted">—</span>}</td>
      </tr>)}</tbody></table></div>{pg.bar}</>
      : <Empty title={apps.length ? 'Nobody in this view' : 'No candidates yet'} action={W && !apps.length && <button className="btn primary" onClick={() => setAdding(true)}><Icon n="plus" />Add candidates</button>}>{apps.length ? 'Pick another round.' : d.status === 'Open' ? 'Eligible students can apply from their portal. You can also add candidates yourself or import a Google Form response sheet.' : 'Publish this opportunity so eligible students can apply, or add candidates yourself.'}</Empty>}
    </div>
    {sel.size > 0 && <div className="bulkbar">
      <b>{sel.size} selected</b>
      <select className="select sm" value="" onChange={async (e) => { const v = e.target.value; if (v && await applyBulk(st, toast, sel.ids(), { stage: v }, `${sel.size} moved to ${v}`)) sel.clear(); }} aria-label="Move to round"><option value="">Move to round…</option>{stages.map((x) => <option key={x}>{x}</option>)}<optgroup label="Close out">{CLOSED_OUTCOMES.map((x) => <option key={x}>{x}</option>)}</optgroup></select>
      <select className="select sm" value="" onChange={async (e) => { const v = e.target.value; if (v && await applyBulk(st, toast, sel.ids(), { attendance: v === '—' ? '' : v }, 'Attendance saved')) sel.clear(); }} aria-label="Attendance"><option value="">Attendance…</option><option>Present</option><option>Absent</option><option>—</option></select>
      {R && <select className="select sm" value="" onChange={async (e) => { const v = e.target.value; if (v && await applyBulk(st, toast, sel.ids(), { role: v === '__none' ? '' : v }, v === '__none' ? 'Role cleared' : `${sel.size} now considered for ${roleName(d, v)}`)) sel.clear(); }} aria-label="Assign role"><option value="">Assign role…</option>{d.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}<option value="__none">No role</option></select>}
      <button className="btn sm" onClick={() => setExp(sel.ids())}><Icon n="down" />Export</button>
      <button className="btn sm" onClick={async () => { if (await confirm({ title: `Remove ${sel.size} candidates?`, body: 'Their applications for this opportunity are deleted. Students can apply again while it is open.', danger: true, ok: 'Remove' }) && await applyBulk(st, toast, sel.ids(), { remove: true }, 'Removed')) sel.clear(); }}><Icon n="trash" />Remove</button>
      <button className="btn sm right" onClick={sel.clear}>Clear</button>
    </div>}
    {open && <CandidateModal d={d} app={apps.find((a) => a.id === open)} onClose={() => setOpen(null)} onStudent={(sid) => { setOpen(null); onStudent(sid); }} />}
    {adding && <AddCandidates d={d} apps={apps} onClose={() => setAdding(false)} />}
    {exp && <ExportModal d={d} apps={Array.isArray(exp) ? apps.filter((a) => exp.includes(a.id)) : list.map((r) => r.a)} onClose={() => setExp(false)} />}
  </>;
}

function CandidateModal({ d, app, onClose, onStudent }) {
  const st = useStore(); const toast = useToast();
  const s = app && st.sById.get(app.studentId);
  const [f, setF] = useState(() => ({ stage: app?.stage, note: '', attendance: app?.attendance || '', remarks: app?.remarks || '', feedback: app?.feedback || '', interviewAt: app?.interviewAt || '' }));
  const el = useMemo(() => (app && s ? candElig(st, d, app, s) : { ok: true, reasons: [] }), [st, d, app, s]);
  const parts = useMemo(() => splitAnswers(d, app?.answers), [d, app]);
  const diffs = parts.typed.filter((x) => x.key && compareTyped(x.v, x.key === '__name' ? fullName(s || {}) : s?.[x.key]) === 'diff').length;
  if (!app || !s) return null;
  const save = async () => { try { const r = await patch(`apps/${app.id}`, { ...f, stage: f.stage !== app.stage ? f.stage : undefined }); st.merge('apps', [r.app]); st.replace('offers', r.offers); st.merge('students', r.students); toast('Saved'); onClose(); } catch (e) { toast(e.message, { bad: true }); } };
  const W = st.canWrite;
  return <Modal size="wide" title={fullName(s)} sub={`${s.regNo} · ${s.course}${s.spec1 ? ' · ' + s.spec1 : ''} · ${s.email || 'no email'} · ${s.mobile || 'no mobile'}`} onClose={onClose}
    footer={<><button className="btn ghost" onClick={() => onStudent(s.id)}><Icon n="user" />Full profile</button>{(app.resumeUrl || s.resumeUrl) && <a className="btn ghost" href={app.resumeUrl || s.resumeUrl} target="_blank" rel="noreferrer" title={app.resumeLabel || 'Main resume'}><Icon n="file" />{app.resumeUrl && app.resumeUrl !== s.resumeUrl ? `Resume sent: ${app.resumeLabel || 'for this application'}` : 'Resume'}</a>}<span className="grow" /><button className="btn" onClick={onClose}>Close</button>{W && <button className="btn primary" onClick={save}>Save</button>}</>}>
    <div className="grid2">
      <div>
        <h3 className="serif" style={{ fontSize: 15 }}>Selection progress</h3>
        <Track drive={d} app={app} />
        <p className="xs muted mt">Applied {fmtDT(app.created)} · {SOURCE_TEXT[app.source] || 'added by the team'}</p>
        {(app.history || []).length > 1 && <details><summary className="small" style={{ cursor: 'pointer' }}>Full history</summary>{app.history.map((h, i) => <div key={i} className="xs muted">{fmtDT(h.at)} — {h.stage}{h.note ? ` (${h.note})` : ''}{h.by ? ` · ${h.by}` : ''}</div>)}</details>}
      </div>
      <div className="col" style={{ gap: 12 }}>
        <Field label="Round"><select className="select" value={f.stage} disabled={!W} onChange={(e) => setF({ ...f, stage: e.target.value })}>{stageList(d).map((x) => <option key={x}>{x}</option>)}<optgroup label="Close out">{CLOSED_OUTCOMES.map((x) => <option key={x}>{x}</option>)}</optgroup></select></Field>
        {f.stage !== app.stage && <Field label="Note for this change (optional)"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>}
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Field label="Attendance"><select className="select" value={f.attendance} disabled={!W} onChange={(e) => setF({ ...f, attendance: e.target.value })}><option value="">—</option><option>Present</option><option>Absent</option>{f.attendance && !['Present', 'Absent'].includes(f.attendance) && <option>{f.attendance}</option>}</select></Field>
          <Field label="Interview slot"><input className="input" value={f.interviewAt} disabled={!W} onChange={(e) => setF({ ...f, interviewAt: e.target.value })} placeholder="e.g. Panel 2, 11:30" /></Field>
        </div>
        <Field label="Remarks (team only)"><input className="input" value={f.remarks} disabled={!W} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
        <Field label="Company feedback (team only)"><textarea className="textarea" value={f.feedback} disabled={!W} onChange={(e) => setF({ ...f, feedback: e.target.value })} /></Field>
      </div>
    </div>
    {!el.ok && <div className="note bad-note mt"><b>Not eligible on college records:</b> {el.reasons.join('; ')}</div>}
    {parts.own.length > 0 && <><h3 className="mt" style={{ fontSize: 15 }}>Answers for this opportunity</h3><dl className="kv">{parts.own.map((x) => <Fragment key={x.key}><dt>{x.q}</dt><dd>{String(x.v) || '—'}</dd></Fragment>)}</dl></>}
    {parts.typed.length > 0 && <details className="mt typed"><summary><b>Details the student typed in the form</b> <span className="small muted">· {parts.typed.length} fields{diffs ? <>, <span style={{ color: 'var(--bad)' }}>{diffs} differ from college records</span></> : ', none conflict with college records'}</span></summary>
      <table className="tbl compact mt8"><thead><tr><th>Question</th><th>In the form</th><th>College record</th></tr></thead><tbody>{parts.typed.map((x) => { const rec = x.key === '__name' ? fullName(s) : x.key ? s[x.key] : ''; const c = x.key ? compareTyped(x.v, rec) : 'same'; return <tr key={x.q} className={c === 'same' ? '' : c} title={c === 'close' ? 'Nearly the same (rounding, spelling or short form)' : c === 'diff' ? 'Differs from the college record' : ''}><td className="small">{x.q}</td><td className="small">{String(x.v) || '—'}</td><td className="small">{x.key ? (String(rec ?? '') || <span className="muted">empty</span>) : <span className="muted">—</span>}</td></tr>; })}</tbody></table>
      <p className="xs muted">The portal and company exports use the college record. Empty profile fields were filled from the form; nothing else was changed.</p></details>}
  </Modal>;
}

/* ---------- add candidates with filters ---------- */
function AddCandidates({ d, apps, onClose }) {
  const st = useStore(); const toast = useToast();
  const [useRules, setUseRules] = useState(true);
  const [f, setF] = useState({ elig: {} });
  const [q, setQ] = useState('');
  const [as, setAs] = useState('Profile Submitted');
  const sel = useSelection();
  const taken = new Set(apps.map((a) => a.studentId));
  const pool = st.students.filter((s) => !taken.has(s.id) && (!useRules || checkEligibility(s, d.eligibility, { offers: st.activeOfferCount(s.id), drive: d }).ok) && matches(s, { ...f, q }, { offers: st.activeOfferCount(s.id) }));
  const go = async () => { try { const r = await post(`drives/${d.id}/applicants`, { studentIds: sel.ids(), stage: as }); st.merge('apps', r.added); st.replace('offers', r.offers); toast(`${r.added.length} candidates added`); onClose(); } catch (e) { toast(e.message, { bad: true }); } };
  return <Modal size="xwide" title="Add candidates" sub="Pick students to put forward for this opportunity, e.g. when the company asks the placement cell for profiles directly." onClose={onClose}
    footer={<><span className="small muted">Start as</span><select className="select" style={{ width: 200 }} value={as} onChange={(e) => setAs(e.target.value)}>{stageList(d).slice(0, 4).map((x) => <option key={x}>{x}</option>)}</select><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!sel.size} onClick={go}>Add {sel.size || ''} candidates</button></>}>
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.1fr)' }}>
      <div>
        <label className="check mb"><input type="checkbox" checked={useRules} onChange={(e) => setUseRules(e.target.checked)} />Only students who meet this opportunity’s eligibility</label>
        {useRules && <div className="row wrap mb">{describeEligibility(d.eligibility).map((x) => <Chip key={x} tone="brand">{x}</Chip>)}</div>}
        <details open={!useRules}><summary className="small" style={{ cursor: 'pointer', fontWeight: 600 }}>Extra filters</summary><div className="mt8"><EligibilityFields mode="filter" value={f.elig} batches={st.batchesAll} structure={st.settings.structure} onChange={(e) => setF({ ...f, elig: e })} /></div></details>
      </div>
      <div>
        <div className="row mb8"><SearchBox value={q} onChange={setQ} placeholder="Search…" style={{ flex: 1 }} /><button className="btn sm" onClick={() => sel.setAll(pool.map((s) => s.id), true)}>Select all {pool.length}</button>{sel.size > 0 && <button className="btn sm ghost" onClick={sel.clear}>Clear</button>}</div>
        <div className="card" style={{ maxHeight: 460, overflow: 'auto' }}>
          {pool.slice(0, 500).map((s) => <label key={s.id} className="list-row check" style={{ padding: '8px 12px', display: 'flex' }}><input type="checkbox" checked={sel.has(s.id)} onChange={() => sel.toggle(s.id)} /><div className="grow"><b>{fullName(s)}</b> <span className="xs muted">{s.regNo}</span><div className="xs muted">{s.course} · {s.spec1 || '—'}{s.spec2 ? ' / ' + s.spec2 : ''} · UG {pct(s.ugPct)} · PG {pct(s.pgPct)}</div></div></label>)}
          {!pool.length && <Empty title="Nobody to add">Everyone who matches is already a candidate.</Empty>}
        </div>
      </div>
    </div>
  </Modal>;
}

/* ---------- kanban board ---------- */
function Board({ d, apps, onStudent }) {
  const st = useStore(); const toast = useToast();
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const cols = [...stageList(d).map((s) => ({ k: s, l: s, apps: apps.filter((a) => a.stage === s) })), { k: '__closed', l: 'Closed out', apps: apps.filter((a) => isClosed(a.stage)) }];
  const drop = async (k) => {
    setOver(null); const a = apps.find((x) => x.id === drag); setDrag(null);
    if (!a || !st.canWrite || k === a.stage || (k === '__closed' && isClosed(a.stage))) return;
    const to = k === '__closed' ? 'Rejected' : k;
    try { const r = await patch(`apps/${a.id}`, { stage: to }); st.merge('apps', [r.app]); st.replace('offers', r.offers); st.merge('students', r.students); toast(`Moved to ${to}`); } catch (e) { toast(e.message, { bad: true }); }
  };
  return <>
    <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(220px, 1fr)', gap: 10, overflowX: 'auto', paddingBottom: 8 }}>
      {cols.map((c) => <div key={c.k} onDragOver={(e) => { e.preventDefault(); setOver(c.k); }} onDragLeave={() => setOver(null)} onDrop={() => drop(c.k)} style={{ background: over === c.k ? 'var(--brand-soft)' : 'var(--sunk)', borderRadius: 12, padding: 8, minHeight: 300 }}>
        <div className="row" style={{ padding: '4px 4px 8px', fontWeight: 700, fontSize: 13 }}>{c.l}<span className="right muted tnum">{c.apps.length}</span></div>
        <div className="col" style={{ gap: 6 }}>{c.apps.map((a) => { const s = st.sById.get(a.studentId); if (!s) return null; return <div key={a.id} draggable={st.canWrite} onDragStart={() => setDrag(a.id)} onClick={() => onStudent(s.id)} className="card" style={{ padding: '8px 10px', cursor: st.canWrite ? 'grab' : 'pointer' }}>
          <b className="trunc" style={{ display: 'block' }}>{fullName(s)}</b><div className="xs muted trunc">{s.regNo} · {s.spec1 || s.course}</div>{c.k === '__closed' && <div className="mt8"><StageChip drive={d} stage={a.stage} /></div>}
        </div>; })}</div>
      </div>)}
    </div>
    {st.canWrite && <p className="xs muted">Drag a card to another round. Dropping on “Closed out” marks it Rejected; open the candidate to pick another outcome.</p>}
  </>;
}

/* ---------- eligible but not applied ---------- */
function EligibleList({ d, apps, onStudent }) {
  const st = useStore(); const toast = useToast();
  const [showNo, setShowNo] = useState(false);
  const taken = new Set(apps.map((a) => a.studentId));
  const all = st.students.map((s) => ({ s, r: checkEligibility(s, d.eligibility, { offers: st.activeOfferCount(s.id), drive: d }) }));
  const ok = all.filter((x) => x.r.ok && !taken.has(x.s.id));
  const no = all.filter((x) => !x.r.ok && !taken.has(x.s.id));
  const list = showNo ? no : ok;
  const exp = () => downloadXlsx(`${d.companyName}-eligible-not-applied.xlsx`, [{ name: 'Eligible not applied', rows: [['Name', 'Register no.', 'Programme', 'Specialisation', 'Email', 'Mobile'], ...ok.map(({ s }) => [fullName(s), s.regNo, s.course, [s.spec1, s.spec2].filter(Boolean).join(' / '), s.email, s.mobile])] }]);
  return <>
    <div className="toolbar"><Seg value={showNo ? 'no' : 'ok'} onChange={(v) => setShowNo(v === 'no')} items={[{ k: 'ok', l: 'Eligible, not applied', n: ok.length }, { k: 'no', l: 'Not eligible', n: no.length }]} /><span className="grow" />{!showNo && <><button className="btn" onClick={exp}><Icon n="down" />Export list</button>{st.canWrite && ok.length > 0 && <button className="btn" onClick={async () => { if (!(await confirm({ title: `Add all ${ok.length} as candidates?`, body: 'Use this when the company wants every eligible profile. They start at “Profile Submitted”.', ok: 'Add all' }))) return; try { const r = await post(`drives/${d.id}/applicants`, { studentIds: ok.map((x) => x.s.id), stage: 'Profile Submitted' }); st.merge('apps', r.added); toast(`${r.added.length} added`); } catch (e) { toast(e.message, { bad: true }); } }}>Add all as candidates</button>}</>}</div>
    {!showNo && d.status === 'Open' && ok.length > 0 && <div className="note mb">These students can apply now but haven’t. Export the list to remind them on your WhatsApp group or by mail.</div>}
    <div className="card">{list.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Specialisation</th><th className="num">UG</th><th className="num">PG</th><th>{showNo ? 'Reason' : 'Contact'}</th></tr></thead><tbody>
      {list.slice(0, 400).map(({ s, r }) => <tr key={s.id} className="click" onClick={() => onStudent(s.id)}><td><div className="who"><b>{fullName(s)}</b><span>{s.regNo} · {s.course}</span></div></td><td className="small">{s.spec1 || '—'}{s.spec2 ? ' / ' + s.spec2 : ''}</td><td className="num">{pct(s.ugPct)}</td><td className="num">{pct(s.pgPct)}</td><td className="small">{showNo ? r.reasons.join('; ') : `${s.mobile || ''} ${s.email || ''}`}</td></tr>)}
    </tbody></table></div> : <Empty title={showNo ? 'Everyone is eligible' : 'Nobody left'}>{showNo ? '' : 'Every eligible student has applied or been added.'}</Empty>}</div>
  </>;
}

/* ---------- round results ---------- */
function matchLines(text, students) {
  const byReg = new Map(students.map((s) => [normReg(s.regNo), s]));
  const byEmail = new Map(students.map((s) => [normEmail(s.email), s]).filter(([k]) => k));
  const byMob = new Map(students.map((s) => [last10(s.mobile), s]).filter(([k]) => k.length === 10));
  const byName = new Map(students.map((s) => [fullName(s).toLowerCase().replace(/[^a-z]/g, ''), s]));
  const out = [], miss = [];
  for (const raw of String(text).split(/\n/)) {
    const line = raw.trim(); if (!line) continue;
    const toks = line.split(/[\t,;|]+/).map((t) => t.trim()).filter(Boolean);
    let s = null;
    for (const t of toks) { s = byReg.get(normReg(t)) || byEmail.get(normEmail(t)) || (last10(t).length === 10 ? byMob.get(last10(t)) : null); if (s) break; }
    if (!s) for (const t of toks) { s = byName.get(t.toLowerCase().replace(/[^a-z]/g, '')); if (s) break; }
    if (s) out.push(s); else miss.push(line);
  }
  return { found: [...new Map(out.map((s) => [s.id, s])).values()], miss };
}
function RoundResults({ d, apps, onDone }) {
  const st = useStore(); const toast = useToast();
  const stages = stageList(d);
  const [text, setText] = useState('');
  const [to, setTo] = useState(stages[2] || stages[1]);
  const [from, setFrom] = useState('');
  const [rest, setRest] = useState('');
  const [busy, setBusy] = useState(false);
  const { found, miss } = useMemo(() => matchLines(text, st.students), [text, st.students]);
  const appBy = new Map(apps.map((a) => [a.studentId, a]));
  const inDrive = found.filter((s) => appBy.has(s.id));
  const notInDrive = found.filter((s) => !appBy.has(s.id));
  const restApps = from ? apps.filter((a) => a.stage === from && !found.some((s) => s.id === a.studentId)) : [];
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; const sh = await readAny(f); setText(sh.flatMap((x) => x.rows.map((r) => r.filter((c) => c !== '').join('\t'))).join('\n')); };
  const run = async () => {
    setBusy(true);
    try {
      if (notInDrive.length) { const r = await post(`drives/${d.id}/applicants`, { studentIds: notInDrive.map((s) => s.id), stage: to }); st.merge('apps', r.added); }
      const ids = inDrive.map((s) => appBy.get(s.id).id);
      if (ids.length) await applyBulk(st, toast, ids, { stage: to, note: 'round result' }, `${ids.length} moved to ${to}`);
      if (rest && restApps.length) await applyBulk(st, toast, restApps.map((a) => a.id), { stage: rest, note: `not in ${to} list` }, `${restApps.length} marked ${rest}`);
      await st.reload();
      onDone();
    } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  return <div className="grid2">
    <div className="card pad">
      <h3>Paste the company’s list</h3>
      <p className="small muted" style={{ marginTop: -6 }}>One student per line. Register numbers, emails, mobile numbers or exact names all work — copy straight from the company’s Excel or email.</p>
      <textarea className="textarea tnum" style={{ minHeight: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'REG2025014\nREG2025027\nstudent.name@gmail.com\n9876543210'} />
      <div className="row mt8"><span className="small muted">or upload the list:</span><input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} /></div>
    </div>
    <div className="col" style={{ gap: 14 }}>
      <div className="card pad">
        <Field label="Move these students to"><select className="select" value={to} onChange={(e) => setTo(e.target.value)}>{stages.map((x) => <option key={x}>{x}</option>)}<optgroup label="Close out">{CLOSED_OUTCOMES.map((x) => <option key={x}>{x}</option>)}</optgroup></select></Field>
        <div className="row wrap mt8"><Chip tone="ok">{inDrive.length} candidates matched</Chip>{notInDrive.length > 0 && <Chip tone="info">{notInDrive.length} not yet candidates — will be added</Chip>}{miss.length > 0 && <Chip tone="bad">{miss.length} not found</Chip>}</div>
        {miss.length > 0 && <details className="mt8"><summary className="small" style={{ cursor: 'pointer' }}>Lines not matched</summary>{miss.map((m, i) => <div key={i} className="xs muted">{m}</div>)}</details>}
      </div>
      <div className="card pad">
        <h3>Everyone else</h3>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Field label="Candidates still at"><select className="select" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">— leave them —</option>{stages.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Mark them as"><select className="select" value={rest} disabled={!from} onChange={(e) => setRest(e.target.value)}><option value="">— no change —</option>{CLOSED_OUTCOMES.map((x) => <option key={x}>{x}</option>)}</select></Field>
        </div>
        {from && rest && <p className="small muted">{restApps.length} candidates at “{from}” who are not on the list become “{rest}”.</p>}
      </div>
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !found.length} onClick={run}>{busy ? 'Updating…' : `Update ${found.length} candidates`}</button>
    </div>
  </div>;
}

/* ---------- import Google Form responses ---------- */
const STAGE_RE = /^(status|stage|result|round|selection status)$/i;
function ImportResponses({ d, onDone }) {
  const st = useStore(); const toast = useToast();
  const [sheet, setSheet] = useState(null);
  const [create, setCreate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const onFile = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const sheets = await readAny(f);
    const best = sheets.map((s) => { const h = headerIndex(s.rows); return { ...s, h, n: Object.keys(mapHeaders(s.rows[h] || []).map).length }; }).sort((a, b) => b.n - a.n)[0];
    setSheet({ ...best, all: sheets, file: f.name }); setRes(null);
  };
  const parsed = useMemo(() => {
    if (!sheet) return [];
    const head = sheet.rows[sheet.h] || [];
    const { map } = mapHeaders(head);
    const colOf = {}; head.forEach((h, i) => { if (map[h]) colOf[i] = map[h]; });
    return sheet.rows.slice(sheet.h + 1).map((r, i) => {
      const profile = {}; const answers = {}; let stage = '', attendance = '', remarks = '', name = '', appliedAt = '';
      head.forEach((h, c) => {
        const v = r[c]; if (v === '' || v == null) return;
        const hs = String(h).trim();
        if (/^timestamp$/i.test(hs)) { const t = v instanceof Date ? v : new Date(v); if (!isNaN(t)) appliedAt = t.toISOString(); return; }
        if (STAGE_RE.test(hs)) { stage = String(v); return; }
        if (/attendance/i.test(hs)) { attendance = String(v); return; }
        if (/remark/i.test(hs)) { remarks = String(v); return; }
        const k = colOf[c];
        if (k === '__name') { name = titleCase(v); Object.assign(profile, splitName(name)); return; }
        if (k) { profile[k] = v instanceof Date ? dateToYMD(v) : v; if (!['regNo', 'email', 'mobile'].includes(k)) answers[hs] = v instanceof Date ? dateToYMD(v) : String(v); return; }
        if (!/^(s\.? ?no|sl\.? ?no)$/i.test(hs)) answers[hs] = v instanceof Date ? dateToYMD(v) : String(v);
      });
      return { row: sheet.h + i + 2, regNo: profile.regNo, email: profile.email, mobile: profile.mobile, name, profile, answers, stage, attendance, remarks, appliedAt };
    }).filter((x) => x.regNo || x.email || x.mobile);
  }, [sheet]);
  const run = async () => {
    setBusy(true);
    try {
      const r = { added: [], updated: [], notFound: [], createdStudents: [] };
      for (let i = 0; i < parsed.length; i += 200) {
        const x = await post(`drives/${d.id}/applicants`, { rows: parsed.slice(i, i + 200), createMissing: create });
        r.added.push(...x.added); r.updated.push(...x.updated); r.notFound.push(...x.notFound); r.createdStudents.push(...x.createdStudents);
        st.merge('apps', [...x.added, ...x.updated]); st.replace('offers', x.offers); st.merge('students', x.students);
      }
      setRes(r); toast(`${r.added.length} added, ${r.updated.length} updated`);
    } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  if (res) return <div className="card pad">
    <h3>Import finished</h3>
    <p>{res.added.length} new candidates, {res.updated.length} updated{res.createdStudents.length ? `, ${res.createdStudents.length} new students created (not in the master data; check them in Students)` : ''}.</p>
    {res.notFound.length > 0 && <><div className="note warn">{res.notFound.length} rows could not be matched to a student:</div><div className="mt8" style={{ maxHeight: 240, overflow: 'auto' }}>{res.notFound.map((x, i) => <div key={i} className="small">Row {x.row}: {x.name || '—'} {x.regNo} {x.email}</div>)}</div></>}
    <button className="btn primary mt" onClick={onDone}>See candidates</button>
  </div>;
  return <div className="card pad">
    <h3>Import a Google Form response sheet</h3>
    <p className="small muted" style={{ marginTop: -6, maxWidth: '75ch' }}>For drives you ran through a Google Form. Each row is matched to a student by register number, then email, then mobile. Extra columns (preferred role, relocation, etc.) are kept as the candidate’s answers. A column named Status, Stage or Result moves them to that round.</p>
    <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={onFile} />
    {sheet && <>
      <div className="row wrap mt"><Chip tone="info">{sheet.file} → “{sheet.name}”</Chip><Chip>{parsed.length} responses</Chip><Chip tone="ok">{parsed.filter((p) => st.students.some((s) => normReg(s.regNo) === normReg(p.regNo) || (p.email && normEmail(s.email) === normEmail(p.email)))).length} match the master data</Chip></div>
      {sheet.all.length > 1 && <Field label="Sheet" style={{ maxWidth: 320, marginTop: 10 }}><select className="select" value={sheet.name} onChange={(e) => { const s = sheet.all.find((x) => x.name === e.target.value); const h = headerIndex(s.rows); setSheet({ ...sheet, ...s, h }); }}>{sheet.all.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>}
      <label className="check mt"><input type="checkbox" checked={create} onChange={(e) => setCreate(e.target.checked)} />Create a student record for register numbers not in the master data</label>
      <div><button className="btn primary mt" disabled={busy || !parsed.length} onClick={run}>{busy ? 'Importing…' : `Import ${parsed.length} responses`}</button></div>
    </>}
  </div>;
}

/* ---------- export for company ---------- */
const EXP_DEFAULT = ['regNo', 'firstName', 'lastName', 'gender', 'dob', 'email', 'mobile', 'course', 'spec1', 'spec2', 'tenthPct', 'twelfthPct', 'ugCourse', 'ugPct', 'pgPct', 'city', 'state', 'languages', 'resumeUrl'];
// Answer columns for the company file: one per question of the opportunity (portal answers by id and Google Form
// answers by title end up in the same column), then the form's other questions, then (optional) typed profile details.
function answerColumns(d, apps) {
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const allKeys = [...new Set(apps.flatMap((a) => Object.keys(a.answers || {})))];
  const used = new Set();
  const cols = [];
  for (const q of d.questions || []) {
    const byTitle = allKeys.filter((k) => k !== q.id && (norm(k) === norm(q.label) || sameQuestion(k, q.label)));
    byTitle.forEach((k) => used.add(k)); used.add(q.id);
    cols.push({ k: 'q:' + q.id, label: q.label, group: 'q', get: (a) => a.answers?.[q.id] ?? byTitle.map((k) => a.answers?.[k]).find((v) => v != null && v !== '') ?? '' });
  }
  const rest = allKeys.filter((k) => !used.has(k));
  const typed = new Set(splitAnswers(d, Object.fromEntries(rest.map((k) => [k, '']))).typed.map((x) => x.q));
  for (const k of rest) cols.push({ k: 'a:' + k, label: k, group: typed.has(k) ? 'typed' : 'form', get: (a) => a.answers?.[k] ?? '' });
  return cols;
}

function ExportModal({ d, apps, onClose }) {
  const st = useStore();
  const elOf = (a) => { const s = st.sById.get(a.studentId); return s ? candElig(st, d, a, s) : { ok: true, reasons: [] }; };
  const [cols, setCols] = useState(EXP_DEFAULT);
  const [withStage, setWithStage] = useState(true);
  const ansCols = useMemo(() => answerColumns(d, apps), [d, apps]);
  const [ans, setAns] = useState(() => new Set(ansCols.filter((c) => c.group !== 'typed').map((c) => c.k)));
  const picked = ansCols.filter((c) => ans.has(c.k));
  const toggle = (k, on) => { const n = new Set(ans); if (on) n.add(k); else n.delete(k); setAns(n); };
  const setGroup = (g, on) => { const n = new Set(ans); ansCols.filter((c) => c.group === g).forEach((c) => (on ? n.add(c.k) : n.delete(c.k))); setAns(n); };
  const fname = `${d.companyName.replace(/[^\w]+/g, '-')}-${(d.role || '').replace(/[^\w]+/g, '-')}-candidates-${todayISO()}`;
  const go = () => {
    const head = ['S. No', ...cols.map((k) => FIELD[k].label), ...picked.map((c) => c.label), ...(withStage ? ['Round', 'Attendance', 'Applied on', 'Applied through', 'Eligibility', 'Flags', 'Resume version'] : []), ...(hasRoles(d) ? ['Role', 'Role preferences'] : [])];
    const rows = apps.map((a, i) => { const s = st.sById.get(a.studentId) || {}; return [i + 1, ...cols.map((k) => (k === 'resumeUrl' ? a.resumeUrl || s.resumeUrl || '' : s[k] ?? '')), ...picked.map((c) => String(c.get(a) ?? '')), ...(withStage ? (() => { const el = elOf(a); return [a.stage, a.attendance || '', String(a.created || '').slice(0, 10), SOURCE_LABEL[a.source] || 'Added by team', el.ok ? 'Eligible' : `Not eligible: ${el.reasons.join('; ')}`, appFlags(a, el).join(', '), a.resumeLabel || 'Main resume']; })() : []), ...(hasRoles(d) ? [roleName(d, a.role), rolesText(d, a)] : [])]; });
    const sheets = [{ name: 'All candidates', rows: [head, ...rows] }];
    // one sheet per role (by the role each candidate is being considered for)
    if (hasRoles(d)) for (const r of d.roles) { const mine = rows.filter((_, i) => apps[i].role === r.id).map((row, k) => [k + 1, ...row.slice(1)]); if (mine.length) sheets.push({ name: r.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), rows: [head, ...mine] }); }
    downloadXlsx(`${fname}.xlsx`, sheets);
    onClose();
  };
  const goJson = () => {
    downloadJson(`${fname}.json`, { opportunity: { company: d.companyName, role: d.role, type: d.type, ctc: d.ctc, driveDate: d.driveDate, rounds: stageList(d) }, exportedAt: new Date().toISOString(), candidates: apps.map((a) => { const s = st.sById.get(a.studentId) || {}; return { ...Object.fromEntries(cols.map((k) => [k, k === 'resumeUrl' ? a.resumeUrl || s.resumeUrl || '' : s[k] ?? ''])), ...(picked.length ? { answers: Object.fromEntries(picked.map((c) => [c.label, c.get(a) ?? ''])) } : {}), ...(withStage ? { round: a.stage, attendance: a.attendance || '', appliedOn: String(a.created || '').slice(0, 10), appliedThrough: SOURCE_LABEL[a.source] || 'Added by team', eligible: elOf(a).ok, notEligibleBecause: elOf(a).reasons, flags: appFlags(a, elOf(a)), ...(hasRoles(d) ? { role: roleName(d, a.role), rolePreferences: (a.roles || []).map((x) => roleName(d, x)) } : {}), history: (a.history || []).map((h) => ({ round: h.stage, at: h.at })) } : {}) }; }) });
    onClose();
  };
  const groups = [['q', 'Questions of this opportunity', 'Answered on the portal or in the Google Form'], ['form', 'Other Google Form questions', 'Asked in the form only'], ['typed', 'Details typed in the Google Form', 'Name, marks, programme… as the student typed them. The college record above is usually what companies want.']];
  return <Modal size="wide" title={`Export ${apps.length} candidates`} sub="Choose the columns the company asked for. Private ID numbers are never included." onClose={onClose} footer={<><button className="btn" onClick={() => setCols(EXP_DEFAULT)}>Default columns</button><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn" onClick={goJson}>Download JSON</button><button className="btn primary" onClick={go}><Icon n="down" />Download Excel</button></>}>
    <h4 className="exp-h">Student details (from the college record)</h4>
    <div className="form-grid">{FIELDS.filter((f) => !f.sensitive).map((f) => <label key={f.key} className="check small"><input type="checkbox" checked={cols.includes(f.key)} onChange={(e) => setCols(e.target.checked ? FIELDS.map((x) => x.key).filter((k) => k === f.key || cols.includes(k)) : cols.filter((k) => k !== f.key))} />{f.label}</label>)}</div>
    {groups.map(([g, title, hint]) => { const l = ansCols.filter((c) => c.group === g); if (!l.length) return null; const on = l.filter((c) => ans.has(c.k)).length; return <div key={g} className="mt">
      <div className="row wrap" style={{ gap: 8 }}><h4 className="exp-h" style={{ margin: 0 }}>{title}</h4><span className="xs muted grow">{hint}</span><button className="btn ghost sm" onClick={() => setGroup(g, on < l.length)}>{on < l.length ? 'Select all' : 'Clear'}</button></div>
      <div className="form-grid mt8">{l.map((c) => <label key={c.k} className="check small" title={c.label}><input type="checkbox" checked={ans.has(c.k)} onChange={(e) => toggle(c.k, e.target.checked)} /><span className="trunc">{c.label}</span></label>)}</div>
    </div>; })}
    <div className="row wrap mt"><label className="check"><input type="checkbox" checked={withStage} onChange={(e) => setWithStage(e.target.checked)} />Round, attendance, applied date, eligibility</label></div>
  </Modal>;
}

/* ---------- details ---------- */
function About({ d }) {
  const st = useStore(); const toast = useToast();
  const [rounds, setRounds] = useState(d.rounds || {});
  const dirty = JSON.stringify(rounds) !== JSON.stringify(d.rounds || {});
  const save = async () => { try { const r = await patch(`drives/${d.id}`, { rounds }); st.merge('drives', [r.drive]); toast('Schedule saved'); } catch (e) { toast(e.message, { bad: true }); } };
  return <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,.9fr)' }}>
    <div className="col" style={{ gap: 16 }}>
      <div className="card pad"><JDView d={d} company={st.companyOf(d)} /></div>
      {d.roles?.length > 0 && <div className="card pad"><h3>Roles <span className="small muted" style={{ fontWeight: 400 }}>· {d.roleMode === 'multi' && d.roles.length > 1 ? `students rank up to ${d.maxRoles || d.roles.length}` : 'students choose one'}</span></h3>
        {d.roles.map((r) => { const n = (st.appsByDrive.get(d.id) || []).filter((a) => a.role === r.id).length; return <div key={r.id} className="list-row" style={{ padding: '8px 0' }}><div className="grow"><b>{r.name}</b>{r.note && <div className="xs muted">{r.note}</div>}</div><span className="small">{r.ctc ? lpa(r.ctc) : ''}{r.openings ? ` · ${r.openings} openings` : ''}</span><span className="small muted" style={{ width: 110, textAlign: 'right' }}>{n} considered</span></div>; })}</div>}
      <div className="card pad"><h3>Eligibility</h3><div className="row wrap">{describeEligibility(d.eligibility).map((x) => <Chip key={x} tone="brand">{x}</Chip>)}</div>
        {(d.questions || []).length > 0 && <><h3 className="mt">Questions asked</h3>{d.questions.map((q) => <div key={q.id} className="small">• {q.label}{q.required ? '' : ' (optional)'}</div>)}</>}</div>
    </div>
    <div className="col" style={{ gap: 16 }}>
      <div className="card pad"><h3>Round schedule</h3><p className="small muted" style={{ marginTop: -6 }}>Students see these on their application timeline.</p>
        {stageList(d).map((s) => <div key={s} className="rs-row"><span className="small">{s}</span><input className="input sm" value={rounds[s]?.date || ''} disabled={!st.canWrite} onChange={(e) => setRounds({ ...rounds, [s]: { ...(rounds[s] || {}), date: e.target.value } })} placeholder="Date / time" /><input className="input sm grow" value={rounds[s]?.venue || ''} disabled={!st.canWrite} onChange={(e) => setRounds({ ...rounds, [s]: { ...(rounds[s] || {}), venue: e.target.value } })} placeholder="Venue / link" /></div>)}
        {st.canWrite && <button className="btn primary sm" disabled={!dirty} onClick={save}>Save schedule</button>}
      </div>
      <div className="card pad"><h3>Company contact</h3><dl className="kv"><dt>HR</dt><dd>{d.hrName || '—'}</dd><dt>Email</dt><dd>{d.hrEmail || '—'}</dd><dt>Phone</dt><dd>{d.hrPhone || '—'}</dd><dt>Bond</dt><dd>{d.bond || '—'}</dd><dt>Openings</dt><dd>{d.openings || '—'}</dd><dt>Received</dt><dd>{fmtDate(d.received)}</dd><dt>Published</dt><dd>{fmtDT(d.publishedAt)}</dd></dl>
        {d.internalNotes && <><h3 className="mt">Internal notes</h3><div className="prose small">{d.internalNotes}</div></>}</div>
      <Activity d={d} />
    </div>
  </div>;
}

// Recent movement on this opportunity, built from each application's round history.
function Activity({ d }) {
  const st = useStore();
  const [all, setAll] = useState(false);
  const ev = useMemo(() => {
    const l = [];
    for (const a of st.appsByDrive.get(d.id) || []) {
      const s = st.sById.get(a.studentId);
      (a.history || []).forEach((h, i) => l.push({ at: h.at, who: s ? fullName(s) : 'A student', sid: a.studentId, what: i === 0 ? `applied${a.source === 'student' ? ' on the portal' : a.source === 'form' && h.by !== 'Google Form' ? ' via Google Form' : ''}` : `moved to ${h.stage}`, by: h.by, note: h.note }));
    }
    for (const n of d.notify || []) l.push({ at: n.at, who: n.by, sid: null, what: `${n.reminder ? 'sent a reminder email to' : n.rest ? 'sent the remaining emails to' : 'emailed'} ${n.students} eligible students${n.team ? ` and ${n.team} team members` : ''}${n.waiting ? ` (${n.waiting} waiting)` : ''}`, by: '' });
    return l.filter((x) => x.at).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  }, [st.appsByDrive, st.sById, d.id, d.notify]);
  const shown = all ? ev.slice(0, 200) : ev.slice(0, 12);
  return <div className="card pad"><h3>Activity</h3>
    {!ev.length ? <p className="small muted" style={{ margin: 0 }}>Nothing yet.</p> : <>
      {shown.map((x, i) => <div key={i} className="list-row" style={{ padding: '7px 0', alignItems: 'flex-start' }}>
        <div className="grow small">{x.sid ? <button className="linkish" onClick={() => st.openStudent(x.sid)}>{x.who}</button> : <b>{x.who}</b>} {x.what}{x.note ? <span className="muted"> · {x.note}</span> : null}<div className="xs muted">{fmtDT(x.at)}{x.by ? ` · ${x.by}` : ''}</div></div>
      </div>)}
      {ev.length > 12 && <button className="btn ghost sm mt8" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${ev.length}`}</button>}
    </>}
  </div>;
}
