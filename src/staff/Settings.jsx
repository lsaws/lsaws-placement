import { useEffect, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Tabs, Field, Chip, Img, ExportMenu, useToast, confirm, Modal } from '../ui.jsx';
import { workbookSheets } from '../lib/backupXlsx.js';
import { FIELDS, SECTIONS, COLLEGE_OWNED, normReg, normEmail } from '../../shared/fields.js';
import { put, post, get } from '../lib/api.js';
import { applyBrand } from '../main.jsx';
import { fmtDT, todayISO } from '../lib/format.js';
import { downloadXlsx, readSheets, readAny, downloadJson } from '../lib/sheets.js';
import { parseWorkbook } from '../lib/workbook.js';
import { runWorkbookImport, runRestore } from '../lib/importRun.js';
import MailSetup from './MailSetup.jsx';

export default function Settings({ onBrand }) {
  const st = useStore();
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab') || (st.isAdmin ? 'brand' : 'data'));
  return <>
    <PageHead title="Settings & data" sub={st.isAdmin ? 'Branding, student portal rules, imports and backups.' : 'Imports and exports. Other settings are managed by the placement head.'} />
    <Tabs value={tab} onChange={setTab} tabs={[st.isAdmin && { k: 'brand', l: 'Branding' }, st.isAdmin && { k: 'portal', l: 'Student portal' }, st.canWrite && { k: 'data', l: 'Data & import' }, st.canWrite && { k: 'mail', l: 'My Google account' }, st.isAdmin && { k: 'audit', l: 'Audit log' }].filter(Boolean)} />
    {tab === 'brand' && <Brand onBrand={onBrand} />}
    {tab === 'portal' && <Portal />}
    {tab === 'data' && <Data />}
    {tab === 'mail' && <MailSetup />}
    {tab === 'audit' && <Audit />}
  </>;
}

function useSaveSettings() {
  const st = useStore(); const toast = useToast();
  return async (patch, msg = 'Settings saved') => { try { const r = await put('settings', patch); st.set({ settings: r.settings }); applyBrand(r.settings); toast(msg); return r.settings; } catch (e) { toast(e.message, { bad: true }); } };
}

function ImageSetting({ label, hint, value, onChange, square }) {
  const toast = useToast();
  const [url, setUrl] = useState(/^https?:/.test(value || '') ? value : '');
  const onFile = (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 480000) return toast('Image must be under 480 KB', { bad: true }); const r = new FileReader(); r.onload = () => { onChange(r.result); setUrl(''); }; r.readAsDataURL(f); };
  return <Field label={label} hint={hint}>
    <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
      <span className={square ? 'mark' : 'clogo'} style={{ width: square ? 56 : 120, height: 56, background: '#fff' }}><Img src={value} alt="" fallback={<span className="xs muted">none</span>} style={{ objectFit: square ? 'contain' : 'cover' }} /></span>
      <div className="col grow" style={{ gap: 6 }}>
        <div className="row"><input className="input" placeholder="https:// link to the image" value={url} onChange={(e) => setUrl(e.target.value)} /><button className="btn" disabled={!/^https:\/\//.test(url)} onClick={() => onChange(url.trim())}>Use link</button></div>
        <div className="row"><label className="btn sm"><Icon n="up" />Upload file<input type="file" hidden accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={onFile} /></label>{value && <button className="btn sm ghost" onClick={() => { onChange(''); setUrl(''); }}>Remove</button>}<span className="xs muted trunc">{value ? (value.startsWith('data:') ? 'Uploaded image' : value) : ''}</span></div>
      </div>
    </div>
  </Field>;
}

function Brand({ onBrand }) {
  const st = useStore(); const save = useSaveSettings();
  const [v, setV] = useState(st.settings);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,.8fr)' }}>
    <div className="card pad col" style={{ gap: 16 }}>
      <Field label="Institution name"><input className="input" value={v.orgName} onChange={set('orgName')} /></Field>
      <div className="form-grid"><Field label="Portal name" hint="Browser tab, sign-in page and emails"><input className="input" value={v.portalName || ''} onChange={set('portalName')} /></Field><Field label="Short name" hint="Shown in the sidebar"><input className="input" value={v.shortName} onChange={set('shortName')} /></Field><Field label="Unit name"><input className="input" value={v.unit} onChange={set('unit')} /></Field></div>
      <ImageSetting label="Logo (full)" hint="Used on the sign-in page. Upload a file, or paste a link to the logo on the college website." value={v.logo} onChange={(x) => setV({ ...v, logo: x })} />
      <ImageSetting square label="Icon (square)" hint="Sidebar and browser tab. A square version of the logo works best." value={v.icon} onChange={(x) => setV({ ...v, icon: x })} />
      <ImageSetting label="Sign-in page photo" hint="A campus photograph behind the sign-in panel." value={v.loginImage} onChange={(x) => setV({ ...v, loginImage: x })} />
      <Field label="Brand colour" hint="Buttons, highlights and the sign-in panel. Pick it to match the logo."><div className="row"><input type="color" value={v.accent} onChange={set('accent')} style={{ width: 48, height: 36, border: 0, background: 'none' }} /><input className="input" value={v.accent} onChange={set('accent')} style={{ width: 120 }} /></div></Field>
      <div className="form-grid"><Field label="Campus address"><input className="input" value={v.address || ''} onChange={set('address')} /></Field><Field label="Website"><input className="input" value={v.website || ''} onChange={set('website')} /></Field><Field label="Placement cell email (shown to students)"><input className="input" type="email" value={v.contactEmail || ''} onChange={set('contactEmail')} /></Field></div>
      <div><button className="btn primary" onClick={async () => { const s = await save({ orgName: v.orgName, shortName: v.shortName, unit: v.unit, accent: v.accent, logo: v.logo, icon: v.icon, loginImage: v.loginImage, address: v.address, website: v.website, contactEmail: v.contactEmail }, 'Branding saved'); if (s) onBrand?.(s); }}>Save branding</button></div>
    </div>
    <div className="card pad"><h3>Preview</h3>
      <div className="auth-art photo" style={{ borderRadius: 12, padding: 20, minHeight: 220, backgroundImage: v.loginImage ? `url("${v.loginImage}")` : undefined, ['--brand']: v.accent }}>
        <div className="row"><span className="mark light" style={{ width: 44, height: 44 }}><Img src={v.icon || v.logo} alt="" fallback={<span className="mark-txt">{v.shortName.slice(0, 4)}</span>} /></span><div><b className="serif" style={{ fontSize: 17, color: '#fff' }}>{v.orgName}</b><div style={{ opacity: .85, color: '#fff' }}>{v.unit}</div></div></div>
        <div style={{ marginTop: 40, color: '#fff', font: '600 22px var(--serif)' }}>Every opportunity, every round, one record.</div>
      </div>
      <p className="xs muted mt">Images used by link depend on the website that hosts them; uploading a copy is more reliable. Every page carries “Built by LSAWS”.</p></div>
  </div>;
}

function Portal() {
  const st = useStore(); const save = useSaveSettings();
  const [v, setV] = useState(st.settings);
  const chk = (k) => <input type="checkbox" checked={!!v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />;
  const editable = new Set(v.studentEditable || []);
  const toggleField = (k, on) => { const n = new Set(editable); on ? n.add(k) : n.delete(k); setV({ ...v, studentEditable: [...n] }); };
  const doSave = () => save({ profileEditOpen: v.profileEditOpen, lockOnApply: v.lockOnApply, requireCompleteProfile: v.requireCompleteProfile, studentEditable: v.studentEditable, allowStudentWithdraw: v.allowStudentWithdraw, studentOfferResponse: v.studentOfferResponse, defaultPlacedPolicy: v.defaultPlacedPolicy });
  return <div className="col" style={{ gap: 16 }}>
    <div className="card pad">
      <h3>Profile editing</h3>
      <label className="check mb8">{chk('profileEditOpen')}<span><b>Students can edit their profile</b> <span className="muted small">— switch off to freeze every profile at once (e.g. before final placements)</span></span></label>
      <label className="check mb8">{chk('lockOnApply')}<span>Lock a student’s profile automatically when they apply for the first time</span></label>
      <label className="check">{chk('requireCompleteProfile')}<span>Students must complete every required profile field before applying</span></label>
      <p className="small muted mt8">You can also lock or unlock any student from their profile, or many at once from the Students page. Locked students can still ask for corrections.</p>
    </div>
    <div className="card pad">
      <h3>Fields students may edit</h3>
      <p className="small muted" style={{ marginTop: -6 }}>Register number, programme, department, batch and login email are always managed by the placement cell.</p>
      {SECTIONS.map((sec) => { const fs = FIELDS.filter((f) => f.section === sec.key && !COLLEGE_OWNED.includes(f.key)); if (!fs.length) return null; return <div key={sec.key} className="mb"><div className="row mb8"><b className="small">{sec.label}</b><button className="btn sm ghost" onClick={() => setV({ ...v, studentEditable: [...new Set([...editable, ...fs.map((f) => f.key)])] })}>All</button><button className="btn sm ghost" onClick={() => setV({ ...v, studentEditable: [...editable].filter((k) => !fs.some((f) => f.key === k)) })}>None</button></div><div className="form-grid">{fs.map((f) => <label key={f.key} className="check small"><input type="checkbox" checked={editable.has(f.key)} onChange={(e) => toggleField(f.key, e.target.checked)} />{f.label}</label>)}</div></div>; })}
    </div>
    <div className="card pad">
      <h3>Applications and offers</h3>
      <label className="check mb8">{chk('allowStudentWithdraw')}<span>Students may withdraw an application before shortlisting</span></label>
      <label className="check mb8">{chk('studentOfferResponse')}<span>Students can accept or decline offers in the portal</span></label>
      <Field label="Default rule for students who already have an offer" hint="Each opportunity can override it"><select className="select" style={{ maxWidth: 360 }} value={v.defaultPlacedPolicy} onChange={(e) => setV({ ...v, defaultPlacedPolicy: e.target.value })}><option value="block">Not allowed (one student, one offer)</option><option value="dream">Dream offers only</option><option value="allow">Allowed</option></select></Field>
    </div>
    <div className="note">Batches, programmes, departments and specialisations are managed on the <b>Batches & programmes</b> page.</div>
    <div><button className="btn primary" onClick={doSave}>Save portal settings</button></div>
  </div>;
}

function Data() {
  const st = useStore(); const toast = useToast();
  const [wb, setWb] = useState(null);
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState(null);
  const onWb = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      if (/\.json$/i.test(f.name)) {
        const j = JSON.parse(await f.text());
        if (['lsaws-placement', 'abbs-placement'].includes(j.app)) return toast('That is a full backup. Use “Restore from backup” below.', { bad: true });
        const arr = (k) => (Array.isArray(j[k]) ? j[k] : []);
        setWb({ name: f.name, data: { students: arr('students'), companies: arr('companies'), drives: arr('drives').length ? arr('drives') : arr('opportunities'), applications: arr('applications'), offers: arr('offers') } });
      } else setWb({ name: f.name, data: parseWorkbook(await readSheets(f)) });
      setReport(null);
    } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); }
  };
  const runWb = async () => {
    try { const r = await runWorkbookImport(wb.data, setBusy); setReport({ ...r, sRes: r.students }); await st.reload(); }
    catch (x) { toast(x.message, { bad: true }); } finally { setBusy(''); }
  };
  const template = () => downloadXlsx('placement-workbook-template.xlsx', [
    { name: 'Students', rows: [FIELDS.filter((f) => !f.sensitive).map((f) => f.label)] },
    { name: 'Companies', rows: [['Company', 'Industry', 'City', 'HR name', 'HR email', 'HR phone']] },
    { name: 'Drives', rows: [['Company', 'Role', 'Type', 'Status', 'CTC (LPA)', 'Pay details', 'Location', 'Received', 'Apply by', 'Drive date', 'Openings', 'Rounds', 'Description', 'HR name', 'HR email', 'HR phone'], ['Example Ltd', 'Management Trainee', 'Full-time', 'Completed', '4.5', '', 'Bengaluru', '2026-09-01', '2026-09-10', '2026-09-19', '5', 'Applied → Shortlisted → Group Discussion → Personal Interview → Selected → Placed', '', '', '', '']] },
    { name: 'Applications', rows: [['Register No', 'Email', 'Company', 'Role', 'Stage', 'Attendance', 'Remarks', 'Applied on', 'Q: Preferred role'], ['REG2025001', '', 'Example Ltd', 'Management Trainee', 'Group Discussion', 'Present', '', '2026-09-05', 'Sales']] },
    { name: 'Offers', rows: [['Register No', 'Email', 'Company', 'Role', 'Type', 'CTC (LPA)', 'Offer date', 'Joining date', 'Status', 'Offer letter']] },
  ]);
  const backup = async () => {
    try {
      setBusy('Preparing backup…');
      downloadJson(`${st.settings.shortName}-placement-backup-${todayISO()}.json`, { app: 'lsaws-placement', version: 1, exportedAt: new Date().toISOString(), settings: st.settings, students: st.allStudents, drives: st.allDrives, apps: st.apps, offers: st.offers, companies: st.companies, notices: st.notices, requests: st.requests });
    } catch (x) { toast(x.message, { bad: true }); } finally { setBusy(''); }
  };
  const restore = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let b; try { b = JSON.parse(await f.text()); } catch { return toast('That file is not a backup', { bad: true }); }
    const replace = await confirm({ title: 'Restore this backup?', body: `Backup from ${fmtDT(b.exportedAt)} with ${b.students?.length || 0} students and ${b.drives?.length || 0} opportunities. Records with the same ID are overwritten; nothing else is deleted.`, ok: 'Restore' });
    if (!replace) return;
    try { await runRestore(b, setBusy); await st.reload(); toast('Backup restored'); } catch (x) { toast(x.message, { bad: true }); } finally { setBusy(''); }
  };
  const d = wb?.data;
  return <div className="col" style={{ gap: 16 }}>
    <div className="card pad">
      <h3>Import a placement workbook</h3>
      <p className="small muted" style={{ marginTop: -6, maxWidth: '80ch' }}>Load past drives in one go: a workbook with sheets named <b>Students</b>, <b>Companies</b>, <b>Drives</b>, <b>Applications</b> and <b>Offers</b> (any of them may be missing). Students are matched by register number, drives by company + role. Running it again updates instead of duplicating.</p>
      <div className="row wrap"><input type="file" accept=".xlsx,.xls,.json" onChange={onWb} /><button className="btn ghost" onClick={template}><Icon n="down" />Excel template</button><button className="btn ghost" onClick={() => downloadJson('placement-workbook-template.json', { students: [{ regNo: 'REG2025001', firstName: 'Asha', lastName: 'Raj', course: 'MBA', batch: st.settings.currentBatch, email: 'asha@example.com', mobile: '9876543210' }], companies: [{ name: 'Example Ltd', industry: 'BFSI', city: 'Bengaluru', contacts: [{ name: '', email: '', phone: '' }] }], drives: [{ companyName: 'Example Ltd', role: 'Management Trainee', type: 'Full-time', status: 'Draft', ctc: '4.5', deadline: '2026-12-10', stages: ['Applied', 'Shortlisted', 'Group Discussion', 'Personal Interview', 'Selected', 'Placed'], jd: { overview: '', responsibilities: '- …', requirements: '- …', skills: ['Excel'] } }], applications: [{ regNo: 'REG2025001', companyName: 'Example Ltd', role: 'Management Trainee', stage: 'Shortlisted' }], offers: [{ regNo: 'REG2025001', company: 'Example Ltd', role: 'Management Trainee', ctc: '4.5', status: 'Offered', offerDate: '2026-12-20' }] })}>JSON template</button></div>
      {d && !report && <><div className="row wrap mt"><Chip tone="info">{wb.name}</Chip><Chip>{d.students.length} students</Chip><Chip>{d.companies.length} companies</Chip><Chip>{d.drives.length} drives</Chip><Chip>{d.applications.length} applications</Chip><Chip>{d.offers.length} offers</Chip></div><button className="btn primary mt" disabled={!!busy} onClick={runWb}>{busy || 'Import workbook'}</button></>}
      {report && <div className="note ok mt">Done. {report.sRes ? `Students: ${report.sRes.created} new, ${report.sRes.updated} updated. ` : ''}{report.drives} opportunities, {report.apps} applications, {report.offers} offers, {report.companies} new companies.{report.notFound.length ? ` ${report.notFound.length} rows not matched.` : ''}</div>}
      {report?.notFound?.length > 0 && <details className="mt8"><summary className="small" style={{ cursor: 'pointer' }}>Rows not matched</summary><div style={{ maxHeight: 240, overflow: 'auto' }}>{report.notFound.map((x, i) => <div key={i} className="xs">{x.regNo} · {x.company} — {x.reason}</div>)}</div></details>}
    </div>
    <div className="grid2">
      <div className="card pad"><h3>Students only</h3><p className="small muted" style={{ marginTop: -6 }}>For the master data or a new batch, use Students → Import. It shows every column match before saving.</p></div>
      <div className="card pad"><h3>Google Form responses for one drive</h3><p className="small muted" style={{ marginTop: -6 }}>Open the opportunity → Import responses.</p></div>
    </div>
    {st.isAdmin && <div className="card pad">
      <h3>Backup and restore</h3>
      <p className="small muted" style={{ marginTop: -6 }}>A full backup holds every student, opportunity, application, offer, company, notice and setting. Download one every week and keep it on the college drive.</p>
      <div className="row wrap"><button className="btn primary" disabled={!!busy} onClick={backup}><Icon n="down" />Full backup (.json)</button><button className="btn" onClick={() => downloadXlsx(`${st.settings.shortName}-placement-backup-${todayISO()}.xlsx`, workbookSheets(st))}><Icon n="down" />Full backup (Excel)</button><label className="btn"><Icon n="up" />Restore from backup (.json)<input type="file" accept=".json" hidden onChange={restore} /></label>{busy && <span className="small muted">{busy}</span>}</div>
      <p className="xs muted mt8">The JSON backup restores everything exactly (IDs, history, settings). The Excel backup holds the same records in readable sheets; to load it back, use “Import a placement workbook” above.</p>
    </div>}
  </div>;
}

function Audit() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { get('audit').then((r) => setRows(r.rows)).catch(() => setRows([])); }, []);
  if (!rows) return <p className="muted">Loading…</p>;
  const l = rows.filter((r) => !q || `${r.actor} ${r.action} ${r.target} ${r.detail}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <div className="toolbar"><input className="input" style={{ maxWidth: 360 }} placeholder="Filter by person, action or record…" value={q} onChange={(e) => setQ(e.target.value)} /><span className="small muted">Last 500 actions</span><span className="grow" /><ExportMenu onExcel={() => downloadXlsx(`audit-log-${todayISO()}.xlsx`, [{ name: 'Audit log', rows: [['When', 'Who', 'Action', 'Record', 'Detail'], ...l.map((r) => [r.ts, r.actor, r.action, r.target, r.detail])] }])} onJson={() => downloadJson(`audit-log-${todayISO()}.json`, l)} /></div>
    <div className="card"><div className="tbl-wrap" style={{ maxHeight: 640 }}><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead><tbody>{l.map((r, i) => <tr key={i}><td className="nowrap small">{fmtDT(r.ts)}</td><td className="small">{r.actor}</td><td className="small"><code>{r.action}</code></td><td className="small">{r.target}</td><td className="xs muted trunc" style={{ maxWidth: 260 }}>{r.detail}</td></tr>)}</tbody></table></div></div>
  </>;
}
