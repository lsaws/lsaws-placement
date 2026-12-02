import { Fragment, useEffect, useMemo, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Link } from 'react-router-dom';
import { Icon, Chip, Empty, Field, SearchBox, Menu, Modal, useToast, confirm } from '../ui.jsx';
import { get, post, patch } from '../lib/api.js';
import { fmtDT, copy } from '../lib/format.js';
import { fullName } from '../../shared/fields.js';
import { buildFormSpec, FORM_BUILDER_GS, questionItems, formSig } from '../../shared/formspec.js';

// The Apps Script for one opportunity. createForm builds the full default form and connects it in one run;
// setUp connects a form the team already has (run from inside that form).
export function formScript(d, url, key, spec) {
  const label = `${d.companyName || ''} — ${d.role || d.title || ''}`.replace(/[*/\\]/g, ' ');
  const roles = (d.roles || []).map((r) => r.name);
  const multi = d.roleMode === 'multi' && roles.length > 1;
  const picks = multi ? Math.min(+d.maxRoles || roles.length, roles.length) : 1;
  return `/**
 * ${label}
 * Connects a Google Form to this opportunity on the placement portal: every response is added as a candidate.
 *
 * NEW FORM (recommended): open script.google.com → New project, paste this, Save, choose "createForm" and press Run.
 *   It builds the complete application form for this opportunity and connects it. The log shows the student link.
 * EXISTING FORM: open that form → ⋮ → Apps Script, paste this, Save, choose "setUp" and press Run.
 *   It adds the questions the portal needs (if missing) and connects the form.
 */
const PORTAL_URL = '${url}';
const PORTAL_KEY = '${key}';
const ROLES = ${JSON.stringify(roles)};      // roles of this opportunity (from the portal)
const ROLE_PICKS = ${picks};                 // 1 = one role; more = ranked preferences
const QUESTIONS = ${JSON.stringify(questionItems(d))};   // this opportunity's own questions
const SPEC = ${JSON.stringify(spec, null, 1)};

/** Builds the full application form for this opportunity and connects it. */
function createForm() {
  const form = buildForm_(SPEC);
  PropertiesService.getScriptProperties().setProperty('FORM_ID', form.getId());
  connect_(form);
  Logger.log('STUDENT LINK : ' + form.getPublishedUrl());
  Logger.log('EDIT LINK    : ' + form.getEditUrl());
}

/** Connects the form this script belongs to (or the one made by createForm). Run again after roles or questions change. */
function setUp() {
  const form = getForm_();
  addStandardQuestions_(form);
  const more = syncPortalQuestions_(form, QUESTIONS);
  if (more.length) Logger.log('Added the opportunity\'s questions: ' + more.join(', '));
  connect_(form);
}

function connect_(form) {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendToPortal')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendToPortal').forForm(form).onFormSubmit().create();
  const res = postJson_(PORTAL_URL, { key: PORTAL_KEY, test: true, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(), editUrl: form.getEditUrl(), items: formItems_(form) });
  Logger.log(res.getResponseCode() === 200 ? 'Connected. New responses will reach the portal automatically.' : 'Not connected: ' + res.getContentText());
}

function getForm_() {
  try { const f = FormApp.getActiveForm(); if (f) return f; } catch (err) { /* standalone project */ }
  const id = PropertiesService.getScriptProperties().getProperty('FORM_ID');
  if (!id) throw new Error('Run createForm first, or paste this script into the form itself (⋮ → Apps Script).');
  return FormApp.openById(id);
}

/** Runs by itself on every submission. */
function sendToPortal(e) {
  postRetry_(PORTAL_URL, payload_(PORTAL_KEY, getForm_(), e.response));
}

/** Optional: sends responses that arrived before the connection (the portal skips duplicates). */
function sendExistingResponses() {
  const form = getForm_();
  const all = form.getResponses();
  all.forEach((r) => postRetry_(PORTAL_URL, payload_(PORTAL_KEY, form, r)));
  Logger.log('Sent ' + all.length + ' responses.');
}

/** For an existing form: adds the questions the portal needs, at the top, unless they exist already. */
function addStandardQuestions_(form) {
  const added = addPortalQuestions_(form, ROLES, ROLE_PICKS);
  if (added.length) Logger.log('Added: ' + added.join(', '));
}
${FORM_BUILDER_GS}`;
}

export default function FormIntake({ d, onStudent }) {
  const st = useStore(); const toast = useToast();
  const f = d.form || {};
  const W = st.canWrite;
  const [showKey, setShowKey] = useState(false);
  const [mail, setMail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [way, setWay] = useState('');
  const [swap, setSwap] = useState(false);
  useEffect(() => { if (W) get('mail').then(setMail).catch(() => setMail({})); }, [W]);
  const inbox = (st.intake || []).filter((x) => x.driveId === d.id).sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt)));
  const url = `${location.origin}/api/hooks/form/${d.id}`;
  const spec = useMemo(() => buildFormSpec(d, st.settings), [d, st.settings]);
  const act = async (action, extra = {}) => {
    try { const r = await post(`drives/${d.id}/form`, { action, ...extra }); st.merge('drives', [r.drive]); toast({ enable: 'Ready: copy the script below', disable: 'Form connection switched off: new responses are refused', regenerate: f.createdVia === 'account' ? 'New key made and sent to your form' : 'New key made — paste the new script into the form', settings: 'Saved' }[action] || 'Saved'); } catch (e) { toast(e.message, { bad: true }); }
  };
  const create = async () => {
    if (f.formId && !(await confirm({ title: 'Create a new form?', body: `“${f.formTitle || 'The current form'}” stops sending responses to this opportunity. Candidates already added stay.`, ok: 'Create new form' }))) return;
    setBusy(true);
    try { const r = await post(`drives/${d.id}/form/create`); st.merge('drives', [r.drive]); toast(r.message); setWay(''); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  const fromForm = (st.appsByDrive.get(d.id) || []).filter((a) => a.source === 'form').length;
  const outOfStep = !!(f.formId && f.syncedSig && f.syncedSig !== formSig(d));
  const sync = async () => { setBusy(true); try { const r = await post(`drives/${d.id}/form/sync`); st.merge('drives', [r.drive]); toast(r.message); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  const hasForm = !!(f.formUrl || f.formTitle);
  const live = f.token && f.enabled !== false;
  const nQ = spec.items.filter((x) => x.type !== 'section').length;
  const canAuto = mail?.connected && mail?.forms;

  return <div className="col" style={{ gap: 16 }}>
    {hasForm ? <div className="card pad form-card">
      <div className="row wrap" style={{ alignItems: 'flex-start', gap: 14 }}>
        <span className="form-ico"><Icon n="form" size={22} /></span>
        <div className="grow" style={{ minWidth: 240 }}>
          <div className="row wrap" style={{ gap: 8 }}><h3 style={{ margin: 0 }}>{f.formTitle || 'Google Form'}</h3>{f.enabled === false ? <Chip tone="bad">Switched off</Chip> : f.connectedAt ? <Chip tone="ok">Connected</Chip> : <Chip tone="warn">Waiting for set-up</Chip>}</div>
          <div className="small muted mt4">{f.createdVia === 'account' ? (f.existingForm ? `An existing form, connected through ${f.createdBy}’s Google account · ${fmtDT(f.madeAt || f.createdAt)}` : `Created from the portal in ${f.createdBy}’s Google Drive · ${fmtDT(f.madeAt || f.createdAt)}`) : `Connected ${f.connectedAt ? fmtDT(f.connectedAt) : '—'} with the copy-paste script`}{f.questions ? ` · ${f.questions} questions` : ''}</div>
          {f.movedTo && <div className="note warn mt8 small">This form was moved to <b>{f.movedTo}</b> on {fmtDT(f.movedAt)}. New responses go there; candidates already added here stay.</div>}
          {f.backfillAt && !f.movedTo && Date.now() - Date.parse(f.backfillAt) < 30 * 60000 && <div className="note mt8 small">Bringing in the form’s {f.existing} earlier responses. They appear within a few minutes; refresh to see them.</div>}
          {f.added?.length > 0 && !f.movedTo && <div className="xs muted mt4 trunc2" title={f.added.join(' · ')}>Added to the form: {f.added.join(' · ')}</div>}
          {f.imported?.length > 0 && !f.movedTo && <div className="xs muted mt4 trunc2" title={f.imported.join(' · ')}>Added to this opportunity from the form: {f.imported.join(' · ')}</div>}
          {outOfStep && !f.movedTo && f.enabled !== false && <div className="note warn mt8 small row wrap" style={{ gap: 10 }}><span className="grow">The roles or questions of this opportunity changed after the form was {f.createdVia === 'account' && !f.existingForm ? 'made' : 'connected'}. {f.createdVia === 'account' ? 'Update the form so students see the same questions.' : 'Copy the script again (⋯ → Show the script), paste it over the old one in the form and run setUp.'}</span>{f.createdVia === 'account' && W && <button className="btn sm primary" disabled={busy} onClick={sync}><Icon n="refresh" />{busy ? 'Updating…' : 'Update the form'}</button>}</div>}
          <div className="form-stats">
            <div><b>{fromForm}</b><span>candidates from the form</span></div>
            <div><b className={inbox.length ? 'warn-t' : ''}>{inbox.length}</b><span>waiting in the inbox</span></div>
            <div><b>{f.lastAt ? fmtDT(f.lastAt) : '—'}</b><span>last response</span></div>
          </div>
        </div>
        <div className="col" style={{ gap: 6, alignItems: 'stretch', minWidth: 190 }}>
          {f.formUrl && <a className="btn primary" href={f.formUrl} target="_blank" rel="noreferrer"><Icon n="external" />Open student form</a>}
          {f.editUrl && W && <a className="btn" href={f.editUrl} target="_blank" rel="noreferrer"><Icon n="edit" />Edit in Google Forms</a>}
          {f.formUrl && <button className="btn ghost" onClick={() => { copy(f.formUrl); toast('Student link copied'); }}><Icon n="copy" />Copy student link</button>}
        </div>
      </div>
      {W && <div className="row wrap mt form-settings">
        <Field label="Responses from students who don’t meet the eligibility rules" style={{ minWidth: 300, flex: '1 1 300px', margin: 0 }}>
          <select className="select" value={f.ineligible || 'accept'} onChange={(e) => act('settings', { ineligible: e.target.value })}><option value="accept">Add as candidates, marked “Not eligible”</option><option value="inbox">Hold in the inbox for review</option></select>
        </Field>
        <span className="grow" />
        {f.enabled === false ? <button className="btn" onClick={() => act('enable')}>Switch on</button> : <button className="btn" onClick={async () => { if (await confirm({ title: 'Switch off this form’s connection?', body: 'The form stays open in Google, but new responses are refused by the portal until you switch it on again. To stop students, close the form in Google Forms too.', ok: 'Switch off' })) act('disable'); }}>Switch off</button>}
        <Menu items={[
          { label: canAuto ? 'Create a new form' : 'Create a new form (connect Google first)', icon: 'plus', fn: canAuto ? create : () => setWay('auto') },
          { label: canAuto ? 'Connect a different form…' : 'Connect a different form (connect Google first)', icon: 'link', fn: canAuto ? () => setSwap(true) : () => setWay('auto') },
          f.createdVia === 'account' && f.formId && { label: 'Update the form from this opportunity', icon: 'refresh', fn: sync },
          { label: 'Show the script', icon: 'copy', fn: () => setWay(way === 'script' ? '' : 'script') },
          { label: 'Make a new key', icon: 'key', fn: async () => { if (await confirm({ title: 'Make a new key?', body: f.createdVia === 'account' ? 'The new key is sent to your form automatically. Use this if the old key was shared by mistake.' : 'The form stops sending until you paste the new script into it and run setUp again. Use this if the old script was shared by mistake.', ok: 'Make new key' })) act('regenerate'); } },
        ]} />
      </div>}
    </div>
    : <div className="card pad">
      <h3 style={{ marginBottom: 4 }}>Google Form for this opportunity</h3>
      <p className="small muted" style={{ margin: 0, maxWidth: '78ch' }}>Students fill one form; each response arrives here by itself. Students are matched by register number, email or mobile and added as candidates with their answers. Empty fields on their profile are filled from the form; nothing the college entered is overwritten. Responses that don’t match a student wait in the inbox.</p>
      {W && <div className="way-grid mt">
        <div className={`way ${way !== 'script' ? 'on' : ''}`}>
          <div className="row" style={{ gap: 8 }}><b>Create it for me</b><Chip tone="ok">Recommended</Chip></div>
          <p className="small muted">The portal builds the complete form ({nQ} questions, in {spec.items.filter((x) => x.type === 'section').length} sections) in your Google Drive and connects it. Nothing to copy or paste.</p>
          {canAuto ? <button className="btn primary" disabled={busy} onClick={create}><Icon n="form" />{busy ? 'Creating the form…' : 'Create Google Form'}</button>
            : mail === null ? <span className="small muted">Checking your Google connection…</span>
            : <div className="note warn small" style={{ margin: 0 }}>{mail?.connected ? <>Your Google connection runs an older script. <Link to="/staff/settings?tab=mail">Update it</Link> (2 minutes) to create forms from here.</> : <>First <Link to="/staff/settings?tab=mail">connect your Google account</Link> (once, about 3 minutes). The same connection sends opportunity emails.</>}</div>}
        </div>
        <div className="way">
          <b>Connect a form you already have</b>
          <p className="small muted">Already sharing a Google Form for this company? Paste its link. New responses arrive here, and the earlier ones are brought in too.</p>
          {canAuto ? <ConnectExisting d={d} compact />
            : <p className="small muted" style={{ margin: 0 }}>Needs your Google account connected first. Or paste the script into that form instead.</p>}
        </div>
        <div className={`way ${way === 'script' ? 'on' : ''}`}>
          <b>Use a script</b>
          <p className="small muted">If you prefer not to connect your account: paste a script into Google Apps Script and press Run (works for a new form or one you have).</p>
          <button className="btn" onClick={() => { if (!f.token) act('enable'); setWay('script'); }}><Icon n="copy" />Show the script</button>
        </div>
      </div>}
      <details className="mt qlist"><summary className="small">See the {nQ} questions in the default form</summary><SpecPreview spec={spec} /></details>
    </div>}

    {W && f.token && (way === 'script' || (!hasForm && f.token && way !== 'auto' && !canAuto)) && <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,.85fr) minmax(0,1.15fr)' }}>
      <div className="card pad">
        <h3>Connect with the script</h3>
        <p className="small" style={{ marginTop: -4 }}><b>New form</b> (recommended): builds the complete form and connects it.</p>
        <ol className="small steps">
          <li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">script.google.com → New project</a>.</li>
          <li>Delete what is in the editor, click <b>Copy script</b> and paste it. Press <b>Ctrl + S</b>.</li>
          <li>In the function list at the top choose <b>createForm</b> and press <b>▶ Run</b>. Allow access: your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>.</li>
          <li>The log shows the student link, and this page shows the form as <b>Connected</b> after a refresh.</li>
        </ol>
        <p className="small mt" style={{ marginBottom: 4 }}><b>A form you already have</b>:</p>
        <ol className="small steps">
          <li>Open the form → <b>⋮</b> (top right) → <b>Apps Script</b>, paste the script there and press <b>Ctrl + S</b>.</li>
          <li>Choose <b>setUp</b> and press <b>▶ Run</b>. It adds register number, name, mobile, resume and role questions if they’re missing, and connects the form.</li>
          <li>Responses from before? Run <b>sendExistingResponses</b> once.</li>
        </ol>
        <p className="xs muted mt8">One script per form. Changed the roles later? Paste the script again and run setUp: the role question is updated, nothing is duplicated.</p>
      </div>
      <div className="card pad">
        <div className="row mb8"><h3 style={{ margin: 0 }} className="grow">Script for this opportunity</h3><button className="btn primary sm" onClick={() => { copy(formScript(d, url, f.token, spec)); toast('Script copied — paste it in Google Apps Script'); }}><Icon n="copy" />Copy script</button></div>
        <pre className="code">{formScript(d, url, showKey ? f.token : '•'.repeat(12), spec)}</pre>
        <button className="btn sm ghost mt8" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide key' : 'Show key'}</button>
        <span className="xs muted"> The key works only for this opportunity. Don’t post the script publicly.</span>
      </div>
    </div>}

    <Inbox d={d} inbox={inbox} onStudent={onStudent} />
    {swap && <Modal title="Connect a different form" sub="The current form stops sending to this opportunity. Candidates already added stay." onClose={() => setSwap(false)} footer={<button className="btn" onClick={() => setSwap(false)}>Close</button>}><ConnectExisting d={d} onDone={() => setSwap(false)} /></Modal>}
  </div>;
}

// Connect a Google Form the team already uses, through the member's connected Google account.
function ConnectExisting({ d, onDone, compact }) {
  const st = useStore(); const toast = useToast();
  const [url, setUrl] = useState('');
  const [addQ, setAddQ] = useState(true);
  const [back, setBack] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async (force = false) => {
    setBusy(true);
    try {
      const r = await post(`drives/${d.id}/form/connect`, { url, addQuestions: addQ, backfill: back, force });
      st.merge('drives', [r.drive]);
      if (r.moved?.length) st.reload();
      toast(r.message); setUrl(''); onDone?.();
    } catch (e) {
      if (e.status === 409 && await confirm({ title: 'Move this form here?', body: e.message, ok: 'Move it here' })) { setBusy(false); return go(true); }
      if (e.status !== 409) toast(e.message, { bad: true });
    } finally { setBusy(false); }
  };
  return <div className="col" style={{ gap: 10, alignItems: 'stretch' }}>
    <Field label="The form’s editor link" hint="Open the form in Google Forms and copy the address from the browser bar (it ends with /edit). The student link won’t work." style={{ margin: 0 }}>
      <input className="input" value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="https://docs.google.com/forms/d/…/edit" />
    </Field>
    <label className="check small"><input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} />Bring in the responses it already has</label>
    <label className="check small"><input type="checkbox" checked={addQ} onChange={(e) => setAddQ(e.target.checked)} />Add what the portal needs if missing: register number, name, mobile{(d.roles || []).length ? ', the role question' : ''}{(d.questions || []).length ? ` and this opportunity’s ${d.questions.length} question${d.questions.length > 1 ? 's' : ''}` : ''}</label>
    <p className="xs muted" style={{ margin: 0 }}>The form’s own extra questions are added to this opportunity, so students applying on the portal answer them too.</p>
    <div className="row" style={{ gap: 8 }}><button className={`btn ${compact ? '' : 'primary'}`} disabled={busy || !url} onClick={() => go(false)}><Icon n="link" />{busy ? 'Connecting…' : 'Connect form'}</button></div>
  </div>;
}

function SpecPreview({ spec }) {
  const groups = []; let cur = null;
  for (const q of spec.items) { if (q.type === 'section') { cur = { title: q.title, qs: [] }; groups.push(cur); } else (cur || (cur = groups[groups.push({ title: '', qs: [] }) - 1])).qs.push(q); }
  return <div className="spec-prev">{groups.map((g, i) => <div key={i}><div className="xs muted spec-h">{g.title}</div>{g.qs.map((q, k) => <div key={k} className="small spec-q">{q.title}{q.required ? <span className="req"> *</span> : <span className="xs muted"> (optional)</span>}{q.choices && q.type !== 'checks' ? <span className="xs muted"> · {q.choices.slice(0, 6).join(', ')}{q.choices.length > 6 ? '…' : ''}</span> : null}{q.type === 'grid' ? <span className="xs muted"> · {q.rows.join(', ')} × {q.columns.join(', ')}</span> : null}</div>)}</div>)}</div>;
}

function Inbox({ d, inbox, onStudent }) {
  const st = useStore(); const toast = useToast();
  const [open, setOpen] = useState(null);
  const [pick, setPick] = useState({});
  const W = st.canWrite;
  const run = async (x, body, msg) => {
    try {
      const r = await patch(`intake/${x.id}`, body);
      st.remove('intake', [r.removed]);
      if (r.app) st.merge('apps', [r.app]);
      if (r.students) st.merge('students', r.students);
      toast(msg);
    } catch (e) { toast(e.message, { bad: true }); }
  };
  return <div className="card pad">
    <div className="row mb8"><h3 style={{ margin: 0 }} className="grow">Form inbox</h3>{inbox.length > 0 && <Chip tone="warn">{inbox.length} waiting</Chip>}</div>
    {!inbox.length ? <p className="small muted" style={{ margin: 0 }}>Nothing waiting. Responses that can’t be matched to a student{(d.form?.ineligible === 'inbox') ? ', or that don’t meet the eligibility rules,' : ''} appear here.</p>
      : inbox.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div className="grow" style={{ minWidth: 260 }}>
          <div className="row wrap"><b>{x.name || '(no name)'}</b><span className="small muted">{[x.regNo, x.email, x.mobile].filter(Boolean).join(' · ') || 'no register number, email or mobile'}</span>
            <Chip tone={x.status === 'Unmatched' ? 'warn' : 'bad'}>{x.status === 'Unmatched' ? 'No matching student' : 'Not eligible'}</Chip>{x.late && <Chip>Late</Chip>}</div>
          {x.reasons?.length > 0 && <div className="xs" style={{ color: 'var(--bad)' }}>{x.reasons.join('; ')}</div>}
          <div className="xs muted">Submitted {fmtDT(x.at)}</div>
          <button className="btn ghost sm" style={{ padding: 0, height: 'auto' }} onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? 'Hide answers' : `Show ${Object.keys(x.answers || {}).length} answers`}</button>
          {open === x.id && <dl className="kv mt8" style={{ gridTemplateColumns: 'minmax(160px, 260px) 1fr' }}>{Object.entries(x.answers || {}).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v || '—'}</dd></Fragment>)}</dl>}
        </div>
        {W && <div className="col" style={{ gap: 6, minWidth: 280 }}>
          {x.status === 'Not eligible' && x.studentId && <div className="row"><button className="btn sm primary" onClick={() => run(x, { action: 'accept' }, 'Added as a candidate')}>Accept anyway</button><button className="btn sm ghost" onClick={() => onStudent(x.studentId)}>Profile</button></div>}
          {x.status === 'Unmatched' && <>
            <StudentPicker value={pick[x.id]} onChange={(sid) => setPick({ ...pick, [x.id]: sid })} hint={x.name || x.regNo} />
            <div className="row wrap">
              <button className="btn sm primary" disabled={!pick[x.id]} onClick={() => run(x, { action: 'link', studentId: pick[x.id] }, 'Linked and added as a candidate')}>Link to this student</button>
              {x.regNo && <button className="btn sm" onClick={async () => { if (await confirm({ title: `Create student ${x.regNo}?`, body: 'A new student record is made from the form answers and added as a candidate. Check the profile afterwards.', ok: 'Create student' })) run(x, { action: 'create' }, 'Student created and added'); }}>Create student</button>}
            </div>
          </>}
          <button className="btn sm ghost danger" style={{ alignSelf: 'flex-start' }} onClick={async () => { if (await confirm({ title: 'Discard this response?', body: 'It is removed from the inbox. It stays in the Google Form’s own responses.', ok: 'Discard', danger: true })) run(x, { action: 'discard' }, 'Discarded'); }}>Discard</button>
        </div>}
      </div>)}
  </div>;
}

function StudentPicker({ value, onChange, hint }) {
  const st = useStore();
  const [q, setQ] = useState(String(hint || '').split(' ')[0] || '');
  const hits = useMemo(() => { const t = q.trim().toLowerCase(); if (t.length < 2) return []; return st.allStudents.filter((s) => `${fullName(s)} ${s.regNo} ${s.email} ${s.mobile}`.toLowerCase().includes(t)).slice(0, 6); }, [q, st.allStudents]);
  const sel = value && st.sById.get(value);
  if (sel) return <div className="row"><Chip tone="brand">{fullName(sel)} · {sel.regNo}</Chip><button className="btn sm ghost" onClick={() => onChange('')}>Change</button></div>;
  return <div><SearchBox value={q} onChange={setQ} placeholder="Find the student…" />{hits.map((s) => <button key={s.id} className="btn ghost sm" style={{ display: 'flex', width: '100%', justifyContent: 'flex-start' }} onClick={() => onChange(s.id)}>{fullName(s)} · {s.regNo}</button>)}</div>;
}
