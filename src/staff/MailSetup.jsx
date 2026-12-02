import { useEffect, useState } from 'react';
import { Icon, Chip, Field, useToast, confirm } from '../ui.jsx';
import { get, post } from '../lib/api.js';
import { fmtDT, copy } from '../lib/format.js';
import { FORM_BUILDER_GS } from '../../shared/formspec.js';

// The Apps Script each team member deploys once under their own Google account: opportunity emails go from them,
// and Google Forms for opportunities are created in their Drive and connected to the portal.
export function mailScript(key) {
  return `/**
 * Placement portal ↔ THIS Google account (version 4)
 *  • sends opportunity emails from this account
 *  • creates each opportunity's Google Form in this account's Drive and connects it to the portal
 *  • connects a Google Form this account already uses, and sends its earlier responses
 *  • keeps each form's questions in step with its opportunity (both ways)
 * Set-up: Save, choose "authorize" above and press Run, then Deploy → New deployment → Web app.
 * Updating from an older version: paste over the old code, Save, run authorize, then
 * Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy (the link stays the same).
 */
const PORTAL_KEY = '${key}';
const SCRIPT_VERSION = 4;

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.key !== PORTAL_KEY) return out_({ ok: false, error: 'Wrong key. Copy the script again from the portal.' });
    const me = Session.getEffectiveUser().getEmail();
    if (b.action === 'ping') return out_({ ok: true, version: SCRIPT_VERSION, sender: me, remaining: MailApp.getRemainingDailyQuota() });
    if (b.action === 'createForm') return out_(createForm_(b, me));
    if (b.action === 'connectForm') return out_(connectForm_(b, me));
    if (b.action === 'syncForm') {
      let form;
      try { form = FormApp.openById(b.formId); } catch (err) { return out_({ ok: false, error: 'This Google account (' + me + ') cannot open the form. Ask its owner to add ' + me + ' as an editor.' }); }
      const added = addPortalQuestions_(form, b.roles || [], b.rolePicks || 1).concat(syncPortalQuestions_(form, b.questions || []));
      postJson_(b.hookUrl, { key: b.hookKey, test: true, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(), editUrl: form.getEditUrl(), items: formItems_(form) });
      return out_({ ok: true, version: SCRIPT_VERSION, added: added });
    }
    if (b.action === 'rekey') {
      const c = JSON.parse(PropertiesService.getScriptProperties().getProperty('form:' + b.formId) || 'null');
      if (!c) return out_({ ok: false, error: 'That form was not made from this account.' });
      c.key = b.hookKey; PropertiesService.getScriptProperties().setProperty('form:' + b.formId, JSON.stringify(c));
      return out_({ ok: true, version: SCRIPT_VERSION });
    }
    if (b.test) {
      MailApp.sendEmail({ to: b.to, subject: b.subject, htmlBody: b.html, name: 'Placement portal' });
      return out_({ ok: true, version: SCRIPT_VERSION, sender: me, remaining: MailApp.getRemainingDailyQuota() });
    }
    let sentStudents = 0, unsent = [];
    (b.batches || []).forEach((x) => {
      if (x.to) {
        if (MailApp.getRemainingDailyQuota() >= x.to.length) MailApp.sendEmail({ to: x.to.join(','), subject: x.subject, htmlBody: x.html, name: b.senderName });
        return;
      }
      const list = x.bcc || [];
      for (let i = 0; i < list.length; i += 45) {
        const part = list.slice(i, i + 45);
        if (MailApp.getRemainingDailyQuota() < part.length + 1) { unsent = unsent.concat(list.slice(i)); break; }
        MailApp.sendEmail({ to: me, bcc: part.join(','), subject: x.subject, htmlBody: x.html, name: b.senderName });
        sentStudents += part.length;
      }
    });
    return out_({ ok: true, version: SCRIPT_VERSION, sender: me, sentStudents: sentStudents, unsent: unsent, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  }
}

/** Builds the opportunity's form, remembers where its responses go, and connects it. */
function createForm_(b, me) {
  const form = buildForm_(b.spec);
  const props = PropertiesService.getScriptProperties();
  props.setProperty('form:' + form.getId(), JSON.stringify({ url: b.hookUrl, key: b.hookKey }));
  pruneTriggers_();
  ScriptApp.newTrigger('sendFormResponse').forForm(form).onFormSubmit().create();
  const res = postJson_(b.hookUrl, { key: b.hookKey, test: true, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(), editUrl: form.getEditUrl() });
  return { ok: true, version: SCRIPT_VERSION, sender: me, formId: form.getId(), url: form.getPublishedUrl(), editUrl: form.getEditUrl(), title: form.getTitle(), connected: res.getResponseCode() === 200 };
}

/** Connects a form this account can edit (made earlier, by hand or by someone else) and queues its earlier responses. */
function connectForm_(b, me) {
  let form;
  try { form = FormApp.openById(b.formId); } catch (err) {
    return { ok: false, error: 'This Google account (' + me + ') cannot open that form. Open the link while signed in as ' + me + ', or ask the form owner to add ' + me + ' as an editor (⋮ → Add collaborators).' };
  }
  const added = b.addQuestions ? addPortalQuestions_(form, b.roles || [], b.rolePicks || 1).concat(syncPortalQuestions_(form, b.questions || [])) : [];
  const props = PropertiesService.getScriptProperties();
  props.setProperty('form:' + form.getId(), JSON.stringify({ url: b.hookUrl, key: b.hookKey }));
  pruneTriggers_();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendFormResponse' && t.getTriggerSourceId() === form.getId())
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendFormResponse').forForm(form).onFormSubmit().create();
  const n = form.getResponses().length;
  if (b.backfill && n) {
    props.setProperty('backfill:' + form.getId(), '0');
    ScriptApp.newTrigger('runBackfill').timeBased().after(5 * 1000).create();
  }
  const res = postJson_(b.hookUrl, { key: b.hookKey, test: true, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(), editUrl: form.getEditUrl(), existing: n, items: formItems_(form) });
  return { ok: true, version: SCRIPT_VERSION, sender: me, formId: form.getId(), url: form.getPublishedUrl(), editUrl: form.getEditUrl(), title: form.getTitle(), responses: n, questions: form.getItems().length, added: added, connected: res.getResponseCode() === 200 };
}

/** Sends the earlier responses of newly connected forms, a few minutes at a time (Google stops a run after 6 minutes). */
function runBackfill() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'runBackfill').forEach((t) => ScriptApp.deleteTrigger(t));
  const props = PropertiesService.getScriptProperties();
  const start = Date.now();
  const keys = props.getKeys().filter((k) => k.indexOf('backfill:') === 0);
  for (const k of keys) {
    const id = k.slice(9);
    const c = JSON.parse(props.getProperty('form:' + id) || 'null');
    if (!c) { props.deleteProperty(k); continue; }
    const form = FormApp.openById(id);
    const all = form.getResponses();
    for (let i = +props.getProperty(k) || 0; i < all.length; i++) {
      if (Date.now() - start > 270000) {
        props.setProperty(k, String(i));
        ScriptApp.newTrigger('runBackfill').timeBased().after(60 * 1000).create();
        return;
      }
      postRetry_(c.url, payload_(c.key, form, all[i]));
    }
    props.deleteProperty(k);
  }
}

/** Runs by itself on every submission to a form connected by this script. */
function sendFormResponse(e) {
  const form = e.source;
  const c = JSON.parse(PropertiesService.getScriptProperties().getProperty('form:' + form.getId()) || 'null');
  if (!c) return;
  postRetry_(c.url, payload_(c.key, form, e.response));
}

/** Google allows 20 triggers per script: drop the ones for forms that are deleted or closed. */
function pruneTriggers_() {
  const props = PropertiesService.getScriptProperties();
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() !== 'sendFormResponse') return;
    if (props.getProperty('backfill:' + t.getTriggerSourceId())) return;
    let keep = false;
    try { const f = FormApp.openById(t.getTriggerSourceId()); keep = f.isAcceptingResponses(); } catch (err) { keep = false; }
    if (!keep) { ScriptApp.deleteTrigger(t); props.deleteProperty('form:' + t.getTriggerSourceId()); }
  });
}

/** Run once (and after every update) so Google asks for permission: email, forms and connecting to the portal. */
function authorize() {
  const n = MailApp.getRemainingDailyQuota();
  FormApp.getActiveForm();
  ScriptApp.getProjectTriggers();
  UrlFetchApp.getRequest('https://www.google.com');
  Logger.log('Allowed. You can send ' + n + ' more emails today. Now deploy as a web app (or deploy a new version).');
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
${FORM_BUILDER_GS}`;
}

export default function MailSetup() {
  const toast = useToast();
  const [m, setM] = useState(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  useEffect(() => { get('mail').then((x) => { setM(x); setUrl(x.url || ''); }).catch((e) => toast(e.message, { bad: true })); }, [toast]);
  if (!m) return <div className="card pad">Loading…</div>;
  const act = async (body, msg) => { setBusy(true); try { const x = await post('mail', body); setM(x); if (body.action === 'disconnect') setUrl(''); toast(x.test || msg); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  const old = m.connected && !m.forms;
  return <div className="col" style={{ gap: 16 }}>
    <div className="card pad">
      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        <div className="grow" style={{ minWidth: 260 }}>
          <h3 style={{ marginBottom: 4 }}>My Google account</h3>
          <p className="small muted" style={{ margin: 0, maxWidth: '75ch' }}>Connect your own Google account once (about 3 minutes). Then the portal can <b>email eligible students</b> from your account when you publish, <b>create each opportunity’s Google Form</b> in your Drive with one click, and <b>connect a form you already use</b> (with its earlier responses) from its link. College Google accounts can send about 1,500 emails a day; personal Gmail only 100.</p>
        </div>
        {m.connected ? <div className="col" style={{ alignItems: 'flex-start', gap: 4 }}>
          <div className="row" style={{ gap: 6 }}><Chip tone="ok">Email</Chip><Chip tone={m.forms ? 'ok' : 'warn'}>{m.forms ? 'Google Forms' : 'Forms: update needed'}</Chip></div>
          <span className="small">Connected as <b>{m.sender}</b></span>{m.quota != null && <span className="xs muted">About {m.quota} emails left today</span>}</div> : <Chip tone="warn">Not connected</Chip>}
      </div>
      {old && <div className="note warn mt"><b>Update your script to create Google Forms from the portal.</b> Your connection runs version {m.version}; forms need version {m.latest}. Click <b>Copy script</b> below, open your project on <a href="https://script.google.com/home" target="_blank" rel="noreferrer">script.google.com</a>, replace all the code with it and press <b>Ctrl + S</b>. Run <b>authorize</b> and allow the new permissions. Then <b>Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy</b> (the link stays the same) and click <b>Check again</b>.</div>}
      {m.lastSent && <p className="xs muted mt8" style={{ marginBottom: 0 }}>Last sent: {m.lastSent.n} students for {m.lastSent.drive}, {fmtDT(m.lastSent.at)}</p>}
      {m.connected && <div className="row mt8" style={{ gap: 8 }}><button className="btn sm" disabled={busy} onClick={() => act({ action: 'check' }, 'Connection checked')}><Icon n="refresh" />Check again</button><button className="btn sm ghost danger" disabled={busy} onClick={async () => { if (await confirm({ title: 'Disconnect your Google account?', body: 'You can still publish opportunities; you will not be able to email students or create forms from the portal until you connect again. Forms already made keep working.', ok: 'Disconnect', danger: true })) act({ action: 'disconnect' }, 'Disconnected'); }}>Disconnect</button></div>}
    </div>
    {!m.key ? <div className="card pad"><button className="btn primary" disabled={busy} onClick={() => act({ action: 'key' }, 'Ready: follow the steps below')}><Icon n="link" />Connect my Google account</button></div> :
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.1fr)' }}>
      <div className="card pad">
        <h3>{m.connected ? 'Set-up steps' : 'Connect (one time)'}</h3>
        <ol className="small steps">
          <li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">script.google.com → New project</a>, signed in with the account you use for placement work.</li>
          <li>Delete what is in the editor, click <b>Copy script</b> here and paste it. Name the project “Placement portal” and press <b>Ctrl + S</b>.</li>
          <li>In the function list at the top choose <b>authorize</b> → <b>▶ Run</b> → choose your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. Google shows this for every script you write yourself; it asks for email, Forms and connecting to the portal.</li>
          <li>Click <b>Deploy → New deployment</b> → the gear next to “Select type” → <b>Web app</b>. Set <b>Execute as: Me</b> and <b>Who has access: Anyone</b> → <b>Deploy</b>.</li>
          <li>Copy the <b>Web app URL</b> (it ends with <code>/exec</code>), paste it below and click <b>Connect</b>. You get a test email.</li>
        </ol>
        <p className="xs muted mt8">If “Anyone” is not offered in step 4, your college Google admin has blocked public web apps; ask IT to allow it for your account. The key in the script only works for your connection; don’t share the script.</p>
        <div className="row wrap mt" style={{ alignItems: 'flex-end' }}>
          <Field label="Web app URL" style={{ flex: '1 1 320px' }}><input className="input" value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="https://script.google.com/macros/s/…/exec" /></Field>
          <button className="btn primary" disabled={busy || !url} onClick={() => act({ action: 'connect', url }, 'Connected')}>{busy ? 'Connecting…' : m.connected ? 'Reconnect' : 'Connect'}</button>
        </div>
      </div>
      <div className="card pad">
        <div className="row mb8"><h3 style={{ margin: 0 }} className="grow">Your script <span className="small muted" style={{ fontWeight: 400 }}>· version {m.latest}</span></h3><button className="btn primary sm" onClick={() => { copy(mailScript(m.key)); toast('Script copied'); }}><Icon n="copy" />Copy script</button></div>
        <pre className="code">{mailScript(show ? m.key : '•'.repeat(12))}</pre>
        <div className="row mt8"><button className="btn sm ghost" onClick={() => setShow(!show)}>{show ? 'Hide key' : 'Show key'}</button><span className="grow" /><button className="btn sm ghost" disabled={busy} onClick={async () => { if (await confirm({ title: 'Make a new key?', body: 'Your current connection stops working until you paste the new script, deploy a new version and connect again.', ok: 'New key' })) act({ action: 'key' }, 'New key made'); }}>New key</button></div>
      </div>
    </div>}
  </div>;
}
