import { useEffect, useState } from 'react';
import { Icon, Chip, Field, useToast, confirm } from '../ui.jsx';
import { get, post } from '../lib/api.js';
import { fmtDT, copy } from '../lib/format.js';

// The Apps Script each team member deploys once under their own Google account, so opportunity emails go from them.
export function mailScript(key) {
  return `/**
 * Placement portal: sends opportunity emails from THIS Google account.
 * Set-up: Save, choose "authorize" above and press Run, then Deploy → New deployment → Web app.
 */
const PORTAL_KEY = '${key}';

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.key !== PORTAL_KEY) return out_({ ok: false, error: 'Wrong key. Copy the script again from the portal.' });
    const me = Session.getEffectiveUser().getEmail();
    if (b.test) {
      MailApp.sendEmail({ to: b.to, subject: b.subject, htmlBody: b.html, name: 'Placement portal' });
      return out_({ ok: true, sender: me, remaining: MailApp.getRemainingDailyQuota() });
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
    return out_({ ok: true, sender: me, sentStudents: sentStudents, unsent: unsent, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  }
}

/** Run once so Google asks for permission to send email as you. */
function authorize() {
  Logger.log('Allowed. You can send ' + MailApp.getRemainingDailyQuota() + ' more emails today. Now deploy as a web app.');
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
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
  return <div className="col" style={{ gap: 16 }}>
    <div className="card pad">
      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        <div className="grow" style={{ minWidth: 260 }}>
          <h3 style={{ marginBottom: 4 }}>My email</h3>
          <p className="small muted" style={{ margin: 0, maxWidth: '75ch' }}>When you publish an opportunity you can choose to email the eligible students and the team. The mail goes from <b>your own Google account</b>, so replies come to your inbox. Each team member connects their own account once (about 3 minutes). College Google accounts can send to about 1,500 people a day; personal Gmail only 100.</p>
        </div>
        {m.connected ? <div className="col" style={{ alignItems: 'flex-start', gap: 4 }}><Chip tone="ok">Connected</Chip><span className="small">Sends as <b>{m.sender}</b></span>{m.quota != null && <span className="xs muted">About {m.quota} emails left today</span>}</div> : <Chip tone="warn">Not connected</Chip>}
      </div>
      {m.lastSent && <p className="xs muted mt8" style={{ marginBottom: 0 }}>Last sent: {m.lastSent.n} students for {m.lastSent.drive}, {fmtDT(m.lastSent.at)}</p>}
      {m.connected && <button className="btn sm ghost danger mt8" disabled={busy} onClick={async () => { if (await confirm({ title: 'Disconnect your email?', body: 'You can still publish opportunities; you just will not be able to email students until you connect again.', ok: 'Disconnect', danger: true })) act({ action: 'disconnect' }, 'Disconnected'); }}>Disconnect</button>}
    </div>
    {!m.key ? <div className="card pad"><button className="btn primary" disabled={busy} onClick={() => act({ action: 'key' }, 'Ready: follow the steps below')}><Icon n="mail" />Set up my email</button></div> :
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.1fr)' }}>
      <div className="card pad">
        <h3>Connect (one time)</h3>
        <ol className="small" style={{ paddingLeft: 18, lineHeight: 1.75, margin: 0 }}>
          <li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">script.google.com → New project</a>, signed in with the account you send placement mail from (for example your college Google account).</li>
          <li>Delete what is in the editor, click <b>Copy script</b> here and paste it. Name the project “Placement portal mail” and press <b>Ctrl + S</b>.</li>
          <li>In the function list at the top choose <b>authorize</b> → <b>▶ Run</b> → choose your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. (Google shows this for every script you write yourself.)</li>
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
        <div className="row mb8"><h3 style={{ margin: 0 }} className="grow">Your script</h3><button className="btn primary sm" onClick={() => { copy(mailScript(m.key)); toast('Script copied'); }}><Icon n="copy" />Copy script</button></div>
        <pre className="code">{mailScript(show ? m.key : '•'.repeat(12))}</pre>
        <div className="row mt8"><button className="btn sm ghost" onClick={() => setShow(!show)}>{show ? 'Hide key' : 'Show key'}</button><span className="grow" /><button className="btn sm ghost" disabled={busy} onClick={async () => { if (await confirm({ title: 'Make a new key?', body: 'Your current connection stops working until you paste the new script, deploy a new version and connect again.', ok: 'New key' })) act({ action: 'key' }, 'New key made'); }}>New key</button></div>
      </div>
    </div>}
  </div>;
}
