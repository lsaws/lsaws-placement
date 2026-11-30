import { Fragment, useMemo, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Icon, Chip, Empty, Field, SearchBox, useToast, confirm } from '../ui.jsx';
import { post, patch } from '../lib/api.js';
import { fmtDT, copy } from '../lib/format.js';
import { fullName } from '../../shared/fields.js';

// The Apps Script the placement team pastes into the Google Form (Extensions / ⋮ → Apps Script).
export function formScript(d, url, key) {
  const label = `${d.companyName || ''} — ${d.role || d.title || ''}`.replace(/[*/\\]/g, ' ');
  const roles = (d.roles || []).map((r) => r.name);
  const multi = d.roleMode === 'multi' && roles.length > 1;
  const picks = multi ? Math.min(+d.maxRoles || roles.length, roles.length) : 1;
  return `/**
 * ${label}
 * Sends every response of this Google Form to the placement portal, which adds the
 * student as a candidate on this opportunity. Set-up: choose "setUp" above and press Run.
 * setUp also adds the standard questions if the form doesn't have them yet.
 */
const PORTAL_URL = '${url}';
const PORTAL_KEY = '${key}';
const ROLES = ${JSON.stringify(roles)};      // roles of this opportunity (from the portal)
const ROLE_PICKS = ${picks};                 // 1 = one role; more = ranked preferences

/** Run once (and again whenever the roles change in the portal). */
function setUp() {
  const form = FormApp.getActiveForm();
  addStandardQuestions_(form);
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendToPortal')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendToPortal').forForm(form).onFormSubmit().create();
  const res = post_({ key: PORTAL_KEY, test: true, formTitle: form.getTitle(), formUrl: form.getPublishedUrl() });
  Logger.log(res.getResponseCode() === 200 ? 'Connected. New responses will reach the portal automatically.' : 'Not connected: ' + res.getContentText());
}

/** Runs by itself on every submission. */
function sendToPortal(e) {
  send_(e.response, FormApp.getActiveForm());
}

/** Optional: sends responses that arrived before setUp (the portal skips duplicates). */
function sendExistingResponses() {
  const form = FormApp.getActiveForm();
  const all = form.getResponses();
  all.forEach((r) => send_(r, form));
  Logger.log('Sent ' + all.length + ' responses.');
}

/** Adds the questions the portal needs, at the top of the form, unless they exist already. */
function addStandardQuestions_(form) {
  try { form.setEmailCollectionType(FormApp.EmailCollectionType.VERIFIED); } catch (err) { form.setCollectEmail(true); }
  const items = form.getItems();
  const has = (re) => items.filter((i) => re.test(i.getTitle()));
  let pos = 0;
  const text = (title, help, re) => {
    if (has(re).length) return;
    const it = form.addTextItem().setTitle(title).setHelpText(help).setRequired(true);
    form.moveItem(it.getIndex(), pos++);
  };
  text('University register number', 'Exactly as on your college ID card', /register|reg\\.? ?no|usn|enrol/i);
  text('Full name', 'As in college records', /^(full )?name|student name|name of the student/i);
  text('Mobile number', '10-digit number', /mobile|phone|contact number|whatsapp/i);
  if (!has(/resume|\\bcv\\b/i).length) { const cv = form.addTextItem().setTitle('Resume link for this application').setHelpText('Optional. Google Drive link set to “Anyone with the link”. Leave empty to use the resume on your portal profile.'); form.moveItem(cv.getIndex(), pos++); }
  if (!ROLES.length) return;
  const old = has(/\\b(role|roles|position|preference)\\b/i)[0];
  if (ROLE_PICKS <= 1) {
    const it = old && old.getType() === FormApp.ItemType.MULTIPLE_CHOICE ? old.asMultipleChoiceItem() : form.addMultipleChoiceItem().setTitle('Role applying for');
    it.setChoiceValues(ROLES).setRequired(true).setHelpText('Choose one role');
    if (!old) form.moveItem(it.getIndex(), pos++);
  } else {
    const rows = []; for (let i = 1; i <= ROLE_PICKS; i++) rows.push(['1st', '2nd', '3rd'][i - 1] ? ['1st', '2nd', '3rd'][i - 1] + ' choice' : i + 'th choice');
    const it = old && old.getType() === FormApp.ItemType.GRID ? old.asGridItem() : form.addGridItem().setTitle('Role preference');
    it.setRows(rows).setColumns(ROLES).setHelpText('Pick your first choice in the first row. Leave lower rows empty if you want fewer roles.');
    try { it.setValidation(FormApp.createGridValidation().requireLimitOneResponsePerColumn().build()); } catch (err) { /* older forms */ }
    if (!old) form.moveItem(it.getIndex(), pos++);
  }
}

function send_(response, form) {
  const answers = response.getItemResponses().map((ir) => {
    const item = ir.getItem();
    let v = ir.getResponse();
    if (item.getType() === FormApp.ItemType.FILE_UPLOAD) v = [].concat(v).map((id) => 'https://drive.google.com/open?id=' + id);
    if (Array.isArray(v)) v = v.map((x) => (Array.isArray(x) ? x.join(' ') : x)).join(', ');
    return { q: item.getTitle(), a: String(v) };
  });
  const payload = {
    key: PORTAL_KEY, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(),
    responseId: response.getId(), timestamp: response.getTimestamp().toISOString(),
    respondentEmail: response.getRespondentEmail() || '', answers: answers,
  };
  for (let i = 0; i < 3; i++) {
    try { const res = post_(payload); if (res.getResponseCode() < 500) return; } catch (err) { /* retry */ }
    Utilities.sleep(2000 * (i + 1));
  }
}

function post_(payload) {
  return UrlFetchApp.fetch(PORTAL_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
}
`;
}

export default function FormIntake({ d, onStudent }) {
  const st = useStore(); const toast = useToast();
  const f = d.form || {};
  const W = st.canWrite;
  const [showKey, setShowKey] = useState(false);
  const inbox = (st.intake || []).filter((x) => x.driveId === d.id).sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt)));
  const url = `${location.origin}/api/hooks/form/${d.id}`;
  const act = async (action, extra = {}) => {
    try { const r = await post(`drives/${d.id}/form`, { action, ...extra }); st.merge('drives', [r.drive]); toast({ enable: 'Google Form connection switched on', disable: 'Google Form connection switched off', regenerate: 'New key made — paste the new script into the form', settings: 'Saved' }[action] || 'Saved'); } catch (e) { toast(e.message, { bad: true }); }
  };
  const fromForm = (st.appsByDrive.get(d.id) || []).filter((a) => a.source === 'form').length;

  return <div className="col" style={{ gap: 16 }}>
    <div className="card pad">
      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        <div className="grow" style={{ minWidth: 240 }}>
          <h3 style={{ marginBottom: 4 }}>Apply through a Google Form</h3>
          <p className="small muted" style={{ margin: 0, maxWidth: '75ch' }}>Connect this opportunity’s Google Form once. Every submission then arrives here by itself: students are matched by register number, email or mobile and added as candidates, with their answers. Responses that don’t match a student wait in the inbox below.</p>
        </div>
        {!f.token ? (W && <button className="btn primary" onClick={() => act('enable')}><Icon n="link" />Set up a Google Form</button>)
          : <div className="col" style={{ alignItems: 'flex-start', gap: 6 }}>
            {f.enabled === false ? <Chip tone="bad">Switched off</Chip> : f.connectedAt ? <Chip tone="ok">Connected</Chip> : <Chip tone="warn">Waiting for set-up</Chip>}
            <span className="xs muted">{fromForm} candidates via the form{f.lastAt ? ` · last response ${fmtDT(f.lastAt)}` : ''}</span>
          </div>}
      </div>
      {f.token && <div className="row wrap mt" style={{ gap: 14 }}>
        {f.formTitle && <span className="small">Form: <b>{f.formTitle}</b>{f.formUrl && <> · <a href={f.formUrl} target="_blank" rel="noreferrer">open form</a></>}</span>}
        <span className="grow" />
        {W && <><Field label="Students who don’t meet the eligibility rules" style={{ minWidth: 300 }}>
          <select className="select" value={f.ineligible || 'accept'} onChange={(e) => act('settings', { ineligible: e.target.value })}><option value="accept">Add as candidates, flagged “Not eligible”</option><option value="inbox">Hold in the inbox for review</option></select>
        </Field>
          {f.enabled === false ? <button className="btn" onClick={() => act('enable')}>Switch on</button> : <button className="btn" onClick={() => act('disable')}>Switch off</button>}
          <button className="btn ghost" onClick={async () => { if (await confirm({ title: 'Make a new key?', body: 'The form stops sending until you paste the new script into it and run setUp again. Use this if the old script was shared by mistake.', ok: 'Make new key' })) act('regenerate'); }}>New key</button></>}
      </div>}
    </div>

    {f.token && W && <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,.85fr) minmax(0,1.15fr)' }}>
      <div className="card pad">
        <h3>Connect the form (about 2 minutes)</h3>
        <ol className="small" style={{ paddingLeft: 18, lineHeight: 1.7, margin: 0 }}>
          <li>Create a blank Google Form (or open the one you use) and give it a title and a short description of the role.</li>
          <li>Click the <b>⋮</b> menu (top right) → <b>Apps Script</b>. A new tab opens.</li>
          <li>Delete everything in the editor, then click <b>Copy script</b> here and paste it in. Press <b>Ctrl + S</b>.</li>
          <li>In the function list at the top, choose <b>setUp</b> and press <b>▶ Run</b>.</li>
          <li>Google asks for permission: choose your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. (Google says “unsafe” for every script that isn’t published; this one is yours.)</li>
          <li>Go back to the form tab and refresh: the standard questions are now at the top, and email collection is set to <b>Verified</b>. Add any extra questions the company wants below them.</li>
          <li>The log says <b>Connected</b>, and this page shows <b>Connected</b> after a refresh. Send the form link to students (use <b>Share</b> on this opportunity).</li>
          <li>Changed the roles later? Copy the script again, paste it over the old one and run <b>setUp</b> again: the role question is updated, nothing is duplicated.</li>
          <li>Already have responses? Choose <b>sendExistingResponses</b> and press <b>▶ Run</b> once.</li>
        </ol>
        <div className="note mt8" style={{ fontSize: 12.5 }}><b>What setUp adds</b> (only if missing): University register number · Full name · Mobile number · Resume link for this application (optional){(d.roles || []).length ? <> · {d.roleMode === 'multi' && d.roles.length > 1 ? `Role preference (a grid: 1st choice, 2nd choice… × ${d.roles.map((r) => r.name).join(', ')})` : `Role applying for (one of: ${d.roles.map((r) => r.name).join(', ')})`}</> : null}. Students are matched by register number first, then their Google sign-in email, then mobile.</div>
        <p className="xs muted mt8">One script per form. If the form is copied for another company, set up the copy from that company’s opportunity.</p>
      </div>
      <div className="card pad">
        <div className="row mb8"><h3 style={{ margin: 0 }} className="grow">Script for this opportunity</h3><button className="btn primary sm" onClick={() => { copy(formScript(d, url, f.token)); toast('Script copied — paste it in the form’s Apps Script editor'); }}><Icon n="copy" />Copy script</button></div>
        <pre className="code">{formScript(d, url, showKey ? f.token : '•'.repeat(12))}</pre>
        <button className="btn sm ghost mt8" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide key' : 'Show key'}</button>
        <span className="xs muted"> The key works only for this opportunity. Don’t post the script publicly.</span>
      </div>
    </div>}

    <Inbox d={d} inbox={inbox} onStudent={onStudent} />
  </div>;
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
