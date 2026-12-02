import { useMemo, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Modal, Field, Tabs, Icon, Chip, Seg, useToast, confirm, DeadlineInput } from '../ui.jsx';
import PublishPreview, { emailAfterPublish } from './PublishPreview.jsx';
import { EligibilityFields } from '../components/Eligibility.jsx';
import { DEFAULT_ELIGIBILITY, checkEligibility, describeEligibility } from '../../shared/eligibility.js';
import { FORGE_STAGES, PRESETS, ROUND_LIBRARY, DRIVE_TYPES, DRIVE_STATUS, CLOSED_OUTCOMES } from '../../shared/stages.js';
import { fullName } from '../../shared/fields.js';
import { post, patch } from '../lib/api.js';
import { JDEditor } from '../components/JobDescription.jsx';
import { CompanyLogo } from '../ui.jsx';
import { fmtDeadline } from '../../shared/time.js';
import JdAutofill from './JdAutofill.jsx';

const QTYPES = [['text', 'Short answer'], ['textarea', 'Paragraph'], ['yesno', 'Yes / No'], ['select', 'Choose one'], ['number', 'Number'], ['url', 'Link']];
const COMMON_Q = ['Preferred role', 'Are you ready to relocate?', 'Do you have a valid driving licence?', 'Can you ride a two-wheeler?', 'Current location (full address)', 'Do you have any backlogs?', 'Expected CTC', 'Notice / availability date'];

export default function DriveEditor({ drive, onClose, onSaved, startWithJD }) {
  const st = useStore(); const toast = useToast();
  const isNew = !drive?.id;
  const [d, setD] = useState(() => ({
    status: 'Draft', type: 'Full-time', stages: FORGE_STAGES, questions: [], showStatus: true, allowWithdraw: true, workMode: 'On-site',
    ...(drive || {}),
    eligibility: { ...DEFAULT_ELIGIBILITY(), placedPolicy: st.settings.defaultPlacedPolicy, batches: st.settings.currentBatch ? [st.settings.currentBatch] : [], ...(drive?.eligibility || {}) },
  }));
  const [tab, setTab] = useState('details');
  const [jdOpen, setJdOpen] = useState(!!startWithJD);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [newStage, setNewStage] = useState('');
  const set = (k) => (e) => setD({ ...d, [k]: e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });

  const elig = useMemo(() => {
    const ok = [], no = [];
    for (const s of st.students) { const r = checkEligibility(s, d.eligibility, { offers: st.activeOfferCount(s.id), drive: d }); (r.ok ? ok : no).push({ s, r }); }
    return { ok, no };
  }, [st.students, d, st]);

  const companyPick = (name) => {
    const c = st.companies.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    setD({ ...d, companyName: name, companyId: c?.id || '', hrName: d.hrName || c?.contacts?.[0]?.name || '', hrEmail: d.hrEmail || c?.contacts?.[0]?.email || '', hrPhone: d.hrPhone || c?.contacts?.[0]?.phone || '' });
  };
  const moveStage = (i, dir) => { const l = [...d.stages]; const j = i + dir; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setD({ ...d, stages: l }); };
  const addStage = (name, at) => { const n = String(name).trim(); if (!n || d.stages.includes(n) || CLOSED_OUTCOMES.includes(n)) return; const l = [...d.stages]; const offerAt = l.findIndex((x) => ['Selected', 'Placed', 'Offer Released'].includes(x)); l.splice(at ?? (offerAt >= 0 ? offerAt : l.length), 0, n); setD({ ...d, stages: l }); setNewStage(''); };
  const setQ = (i, k, v) => { const q = [...d.questions]; q[i] = { ...q[i], [k]: v }; setD({ ...d, questions: q }); };

  const save = async (status, after) => {
    if (!d.companyName?.trim()) { setTab('details'); return toast('Company name is required', { bad: true }); }
    setBusy(true);
    try {
      let companyId = d.companyId;
      if (!companyId) { const c = await post('companies', { name: d.companyName.trim(), contacts: d.hrName || d.hrEmail ? [{ name: d.hrName, email: d.hrEmail, phone: d.hrPhone }] : [] }); st.merge('companies', [c.record]); companyId = c.record.id; }
      const body = { ...d, companyId, status: status || d.status };
      const r = isNew ? await post('drives', body) : await patch(`drives/${drive.id}`, body);
      st.merge('drives', [r.drive]); toast(isNew ? (body.status === 'Open' ? 'Opportunity published' : 'Draft saved') : body.status === 'Open' && drive.status !== 'Open' ? 'Opportunity published' : 'Opportunity saved');
      if (after) await after(r.drive);
      onSaved?.(r.drive);
    } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };

  return <>
<Modal size="xwide" title={isNew ? 'New opportunity' : `Edit: ${drive.companyName}`} sub="Students see an opportunity only after it is published (status Open)." onClose={onClose}
    footer={<><span className="small muted grow"><b className="tnum" style={{ color: 'var(--ink)' }}>{elig.ok.length}</b> of {st.students.length} students eligible</span><button className="btn" onClick={onClose}>Cancel</button>
      {isNew ? <><button className="btn" disabled={busy} onClick={() => save('Draft')}>Save as draft</button><button className="btn primary" disabled={busy} onClick={() => { if (!d.companyName?.trim()) { setTab('details'); return toast('Company name is required', { bad: true }); } setPreview(true); }}>Publish to students</button></> : <button className="btn primary" disabled={busy} onClick={() => (d.status === 'Open' && drive.status !== 'Open' ? setPreview(true) : save())}>Save changes</button>}</>}>
    <Tabs value={tab} onChange={setTab} tabs={[{ k: 'details', l: 'Details' }, { k: 'jd', l: 'Job description' }, { k: 'elig', l: 'Eligibility', n: elig.ok.length }, { k: 'roles', l: 'Roles', n: (d.roles || []).length || null }, { k: 'stages', l: 'Selection rounds', n: d.stages.length }, { k: 'questions', l: 'Application questions', n: d.questions.length }, { k: 'settings', l: 'Visibility' }]} />

    {tab === 'details' && <div className="col" style={{ gap: 16 }}>
      <div className="af-cta"><Icon n="file" size={18} /><span className="grow"><b>Have the company’s email or JD?</b> <span className="muted">Paste it or drop the files: the details, description, eligibility and roles are filled in for you to check.</span></span><button className="btn sm primary" onClick={() => setJdOpen(true)}>Fill from JD</button></div>
      <div className="form-grid">
        <Field label="Company" req><input className="input" list="co-list" value={d.companyName || ''} onChange={(e) => companyPick(e.target.value)} placeholder="Start typing…" /><datalist id="co-list">{st.companies.map((c) => <option key={c.id} value={c.name} />)}</datalist></Field>
        <Field label="Role / designation" req><input className="input" value={d.role || ''} onChange={set('role')} placeholder="e.g. Management Trainee – Sales" /></Field>
        <Field label="Type"><select className="select" value={d.type} onChange={set('type')}>{DRIVE_TYPES.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Status"><select className="select" value={d.status} onChange={set('status')}>{DRIVE_STATUS.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="CTC (LPA)" hint="Number used for reports, e.g. 4.5"><input className="input" inputMode="decimal" value={d.ctc || ''} onChange={set('ctc')} /></Field>
        <Field label="Pay details shown to students" hint="e.g. 3.6 – 4.2 LPA + incentives"><input className="input" value={d.ctcText || ''} onChange={set('ctcText')} /></Field>
        <Field label="Stipend (internships)"><input className="input" value={d.stipend || ''} onChange={set('stipend')} /></Field>
        <Field label="Bond / service agreement"><input className="input" value={d.bond || ''} onChange={set('bond')} placeholder="None" /></Field>
        <Field label="Job location"><input className="input" value={d.location || ''} onChange={set('location')} /></Field>
        <Field label="Work mode"><select className="select" value={d.workMode || ''} onChange={set('workMode')}>{['On-site', 'Hybrid', 'Remote', 'Field'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Openings"><input className="input" inputMode="numeric" value={d.openings || ''} onChange={set('openings')} /></Field>
        <Field label="Received on"><input className="input" type="date" value={d.received || ''} onChange={set('received')} /></Field>
        <Field label="Apply by (IST)" hint={d.deadline ? `Applications close ${fmtDeadline(d.deadline)}. Leave the time empty for 11:59 pm.` : 'Leave the time empty to close at 11:59 pm'}><DeadlineInput value={d.deadline} onChange={(v) => setD({ ...d, deadline: v })} /></Field>
        <Field label="Drive date"><input className="input" type="date" value={d.driveDate || ''} onChange={set('driveDate')} /></Field>
        <Field label="Drive mode"><select className="select" value={d.mode || ''} onChange={set('mode')}><option value="">—</option>{['On campus', 'Virtual', 'At company office', 'Pool campus (other venue)'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Venue / link"><input className="input" value={d.venue || ''} onChange={set('venue')} /></Field>
        <Field label="Job description link"><input className="input" type="url" value={d.jdLink || ''} onChange={set('jdLink')} placeholder="https://" /></Field>
      </div>
      <div className="row" style={{ gap: 12 }}><CompanyLogo company={st.companies.find((c) => c.id === d.companyId)} name={d.companyName} size={44} /><span className="small muted">{d.companyId ? 'Company logo and contacts come from the Companies page.' : 'A new company entry is created when you save. Add its logo on the Companies page.'} Write the full job description in the next tab.</span></div>
      <h3 className="serif" style={{ fontSize: 16 }}>Company contact (team only)</h3>
      <div className="form-grid"><Field label="HR name"><input className="input" value={d.hrName || ''} onChange={set('hrName')} /></Field><Field label="HR email"><input className="input" type="email" value={d.hrEmail || ''} onChange={set('hrEmail')} /></Field><Field label="HR phone"><input className="input" value={d.hrPhone || ''} onChange={set('hrPhone')} /></Field></div>
      <Field label="Internal notes (team only)"><textarea className="textarea" value={d.internalNotes || ''} onChange={set('internalNotes')} /></Field>
    </div>}

    {tab === 'jd' && <JDEditor d={d} setD={setD} />}

    {tab === 'elig' && <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, .9fr)' }}>
      <div>
        <p className="muted" style={{ marginTop: 0 }}>Set what the company asked for. Only students who meet every rule can apply. The rest see the reason.</p>
        <EligibilityFields value={d.eligibility} batches={st.batchesAll} structure={st.settings.structure} onChange={(e) => setD({ ...d, eligibility: e })} />
      </div>
      <div>
        <div className="card pad" style={{ position: 'sticky', top: 0 }}>
          <div className="row"><div className="serif" style={{ fontSize: 30, fontWeight: 600 }}>{elig.ok.length}</div><div className="muted small">eligible<br />{elig.no.length} not eligible</div></div>
          <div className="row wrap mt8">{describeEligibility(d.eligibility).map((x) => <Chip key={x} tone="brand">{x}</Chip>)}</div>
          <div className="mt" style={{ maxHeight: 360, overflow: 'auto' }}>
            {elig.ok.slice(0, 300).map(({ s }) => <div key={s.id} className="list-row" style={{ padding: '6px 0' }}><div className="grow trunc"><b>{fullName(s)}</b> <span className="xs muted">{s.regNo}</span></div><span className="xs muted nowrap">{s.course} {s.spec1 ? '· ' + s.spec1 : ''}</span></div>)}
            {elig.ok.length > 300 && <p className="xs muted">and {elig.ok.length - 300} more…</p>}
          </div>
          {elig.no.length > 0 && <details className="mt8"><summary className="small" style={{ cursor: 'pointer' }}>Why others are not eligible</summary>
            {Object.entries(elig.no.reduce((m, { r }) => { r.reasons.forEach((x) => { const k = x.replace(/[\d.]+%? is below/, 'is below'); m[k] = (m[k] || 0) + 1; }); return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => <div key={k} className="small row"><span className="grow">{k}</span><b className="tnum">{n}</b></div>)}
          </details>}
        </div>
      </div>
    </div>}

    {tab === 'roles' && <RolesEditor d={d} setD={setD} used={(st.appsByDrive.get(drive?.id) || []).reduce((m, a) => { (a.roles || []).forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return m; }, new Map())} />}
    {tab === 'stages' && <div className="grid2">
      <div>
        <p className="muted" style={{ marginTop: 0 }}>The rounds a candidate moves through. Reaching <b>Selected</b> (or Placed / Offer Released) records an offer automatically and marks the student placed.</p>
        <div className="card">{d.stages.map((s, i) => <div key={s} className="list-row" style={{ padding: '8px 12px' }}>
          <span className="tnum muted" style={{ width: 20 }}>{i + 1}</span>
          <input className="input sm grow" value={s} onChange={(e) => { const l = [...d.stages]; l[i] = e.target.value; setD({ ...d, stages: l }); }} aria-label={`Stage ${i + 1}`} />
          <button className="btn ghost icon sm" disabled={i === 0} onClick={() => moveStage(i, -1)} aria-label="Move up"><Icon n="up" size={14} /></button>
          <button className="btn ghost icon sm" disabled={i === d.stages.length - 1} onClick={() => moveStage(i, 1)} aria-label="Move down"><Icon n="down" size={14} /></button>
          <button className="btn ghost icon sm" disabled={d.stages.length <= 2} onClick={() => setD({ ...d, stages: d.stages.filter((x) => x !== s) })} aria-label="Remove"><Icon n="x" size={14} /></button>
        </div>)}</div>
        <div className="row mt8"><input className="input" value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="Add a round, e.g. Case study" onKeyDown={(e) => e.key === 'Enter' && addStage(newStage)} /><button className="btn" onClick={() => addStage(newStage)}>Add</button></div>
        <p className="xs muted mt8">Closing outcomes are always available: {CLOSED_OUTCOMES.join(', ')}.</p>
      </div>
      <div>
        <h3 className="serif" style={{ fontSize: 15, marginBottom: 8 }}>Start from a template</h3>
        <div className="col">{Object.entries(PRESETS).map(([k, p]) => <button key={k} className="btn" style={{ justifyContent: 'flex-start', height: 'auto', padding: '8px 12px', flexDirection: 'column', alignItems: 'flex-start' }} onClick={() => setD({ ...d, stages: p.stages })}><b>{p.label}</b><span className="xs muted" style={{ fontWeight: 400, whiteSpace: 'normal', textAlign: 'left' }}>{p.stages.join(' → ')}</span></button>)}</div>
        <h3 className="serif mt" style={{ fontSize: 15, marginBottom: 8 }}>Insert a round</h3>
        <div className="toggles">{ROUND_LIBRARY.filter((r) => !d.stages.includes(r)).map((r) => <button key={r} onClick={() => addStage(r)}>+ {r}</button>)}</div>
      </div>
    </div>}

    {tab === 'questions' && <div>
      <p className="muted" style={{ marginTop: 0 }}>Extra questions this company wants answered. The student’s profile (marks, specialisation, resume…) is attached automatically — don’t ask for it again. Students answer these on the portal and in the opportunity’s Google Form{d.form?.formId ? ' (after saving, the Google Form tab offers to update the form)' : ''}.</p>
      {d.questions.map((q, i) => <div key={q.id || i} className="card pad mb8"><div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <Field label={<>Question {i + 1}{q.fromForm && <span className="xs muted" style={{ fontWeight: 400 }}> · from the Google Form</span>}</>} style={{ flex: '2 1 280px' }}><input className="input" value={q.label} onChange={(e) => setQ(i, 'label', e.target.value)} /></Field>
        <Field label="Answer type" style={{ flex: '1 1 150px' }}><select className="select" value={q.type} onChange={(e) => setQ(i, 'type', e.target.value)}>{QTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {q.type === 'select' && <Field label="Choices (comma separated)" style={{ flex: '2 1 220px' }}><input className="input" value={q.options || ''} onChange={(e) => setQ(i, 'options', e.target.value)} /></Field>}
        <label className="check" style={{ height: 36 }}><input type="checkbox" checked={!!q.required} onChange={(e) => setQ(i, 'required', e.target.checked)} />Required</label>
        <button className="btn ghost icon" onClick={() => setD({ ...d, questions: d.questions.filter((_, j) => j !== i) })} aria-label="Remove question"><Icon n="trash" /></button>
      </div></div>)}
      <div className="row wrap mt8"><button className="btn" onClick={() => setD({ ...d, questions: [...d.questions, { id: 'q' + Math.random().toString(36).slice(2, 8), label: '', type: 'text', required: true }] })}><Icon n="plus" />Add question</button>
        <span className="small muted">Common:</span>{COMMON_Q.filter((x) => !d.questions.some((q) => q.label === x)).map((x) => <button key={x} className="btn sm ghost" onClick={() => setD({ ...d, questions: [...d.questions, { id: 'q' + Math.random().toString(36).slice(2, 8), label: x, type: /ready|valid|ride|backlog/i.test(x) ? 'yesno' : 'text', required: true }] })}>+ {x}</button>)}</div>
    </div>}

    {tab === 'settings' && <div className="col" style={{ gap: 14 }}>
      <label className="check"><input type="checkbox" checked={d.showStatus !== false} onChange={set('showStatus')} />Students can see their round-by-round status</label>
      <p className="xs muted" style={{ margin: '-8px 0 0 24px' }}>Turn off to hold results until you are ready. Students then see “Applied — results awaited”.</p>
      <label className="check"><input type="checkbox" checked={d.allowWithdraw !== false} onChange={set('allowWithdraw')} />Students may withdraw their application before shortlisting</label>
    </div>}
    {preview && <PublishPreview d={d} onClose={() => setPreview(false)} onConfirm={async (o) => { await save('Open', async (saved) => { setPreview(false); await emailAfterPublish(saved, o, st, toast); }); }} />}
  </Modal>
  {jdOpen && <JdAutofill d={d} onClose={() => setJdOpen(false)} onApply={(patch, n) => { setD((cur) => ({ ...cur, ...patch, jd: { ...(cur.jd || {}), ...(patch.jd || {}) } })); setJdOpen(false); toast(`Filled ${n} items from the JD. Check each tab, then save.`); }} />}
  </>;
}

// Several roles in one opportunity: students choose one, or several in order of preference.
function RolesEditor({ d, setD, used }) {
  const roles = d.roles || [];
  const mode = d.roleMode === 'multi' ? 'multi' : 'single';
  const put = (l) => setD({ ...d, roles: l });
  const setR = (i, k, v) => { const l = [...roles]; l[i] = { ...l[i], [k]: v }; put(l); };
  const add = () => put([...roles, { id: 'r' + Math.random().toString(36).slice(2, 9), name: '', ctc: '', openings: '', note: '' }]);
  const move = (i, dir) => { const l = [...roles]; const j = i + dir; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; put(l); };
  return <div className="col" style={{ gap: 16 }}>
    <p className="small muted" style={{ margin: 0, maxWidth: '80ch' }}>Use roles when one company hires for several positions in the same drive (for example Sales, HR and Finance). Leave this empty for a single-role opportunity. Eligibility and selection rounds are shared by all roles; each candidate carries the role(s) they chose.</p>
    <div className="row wrap" style={{ gap: 16, alignItems: 'flex-end' }}>
      <Field label="Students can choose"><Seg value={mode} onChange={(v) => setD({ ...d, roleMode: v })} items={[{ k: 'single', l: 'One role' }, { k: 'multi', l: 'Several roles, ranked' }]} /></Field>
      {mode === 'multi' && <Field label="How many at most" hint="0 = all roles"><input className="input" type="number" min="0" max="20" style={{ width: 110 }} value={d.maxRoles ?? 0} onChange={(e) => setD({ ...d, maxRoles: e.target.value })} /></Field>}
    </div>
    {roles.length > 0 && <div className="tbl-wrap card"><table className="tbl">
      <thead><tr><th style={{ width: 70 }}>Order</th><th>Role name</th><th style={{ width: 130 }}>CTC (LPA)</th><th style={{ width: 100 }}>Openings</th><th>Note for students</th><th style={{ width: 90 }}></th></tr></thead>
      <tbody>{roles.map((r, i) => <tr key={r.id}>
        <td><div className="row" style={{ gap: 2 }}><button type="button" className="btn icon sm ghost" aria-label="Move up" onClick={() => move(i, -1)}><Icon n="up" size={14} /></button><button type="button" className="btn icon sm ghost" aria-label="Move down" onClick={() => move(i, 1)}><Icon n="down" size={14} /></button></div></td>
        <td><input className="input sm" value={r.name} placeholder="e.g. Sales Executive" onChange={(e) => setR(i, 'name', e.target.value)} aria-label="Role name" /></td>
        <td><input className="input sm" value={r.ctc} placeholder={d.ctc || 'e.g. 4.5'} onChange={(e) => setR(i, 'ctc', e.target.value)} aria-label="CTC" /></td>
        <td><input className="input sm" value={r.openings} onChange={(e) => setR(i, 'openings', e.target.value)} aria-label="Openings" /></td>
        <td><input className="input sm" value={r.note} placeholder="Optional: location, shift, skills…" onChange={(e) => setR(i, 'note', e.target.value)} aria-label="Note" /></td>
        <td><button type="button" className="btn sm ghost danger" onClick={async () => { const n = used.get(r.id) || 0; if (n && !(await confirm({ title: `Remove “${r.name}”?`, body: `${n} candidates chose this role. Their application stays; the role is dropped from their choices.`, ok: 'Remove', danger: true }))) return; put(roles.filter((_, k) => k !== i)); }}>Remove</button></td>
      </tr>)}</tbody></table></div>}
    <div><button type="button" className="btn" onClick={add}><Icon n="plus" />Add a role</button></div>
    {roles.length === 1 && <p className="note warn" style={{ margin: 0 }}>With only one role, students have nothing to choose. Add another, or remove it and use the opportunity’s own role name.</p>}
    {roles.length > 0 && <p className="xs muted" style={{ margin: 0 }}>Connected a Google Form already? After saving, the Google Form tab offers to update the form so its role question matches.</p>}
  </div>;
}
