import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from './StaffApp.jsx';
import { useAuth } from '../main.jsx';
import { Modal, Icon, Chip } from '../ui.jsx';
import { get, post } from '../lib/api.js';
import { fmtDate, lpa, todayISO } from '../lib/format.js';
import { checkEligibility, describeEligibility } from '../../shared/eligibility.js';
import { stageList } from '../../shared/stages.js';
import { JDView } from '../components/JobDescription.jsx';
import { isPast, fmtDeadline } from '../../shared/time.js';

// Shown at the last click before an opportunity goes live (mode 'publish'), or to email students about an open one
// (mode 'email' / 'remind'). Nothing is emailed unless the boxes are ticked.
export default function PublishPreview({ d, mode = 'publish', onClose, onConfirm }) {
  const st = useStore(); const { user } = useAuth(); const nav = useNavigate();
  const [mail, setMail] = useState(null);
  const [emStudents, setEmStudents] = useState(mode !== 'publish');
  const [emTeam, setEmTeam] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { get('mail').then(setMail).catch(() => setMail({ connected: false })); }, []);

  const applied = useMemo(() => new Set((st.appsByDrive.get(d.id) || []).filter((a) => a.stage !== 'Withdrawn').map((a) => a.studentId)), [st.appsByDrive, d.id]);
  const elig = useMemo(() => st.allStudents.filter((s) => checkEligibility(s, d.eligibility, { offers: st.activeOfferCount(s.id), drive: d }).ok), [st.allStudents, d, st]);
  const toEmail = elig.filter((s) => !applied.has(s.id) && /@/.test(s.email || ''));
  const team = (st.team || []).filter((u) => u.email !== user.email && u.status !== 'disabled');
  const roles = (d.roles || []).filter((r) => r.name);

  const checks = [
    !d.companyName && ['bad', 'Company name is missing'],
    !(d.role || d.title) && ['warn', 'No role / title'],
    !d.deadline ? ['warn', 'No “Apply by” date: applications stay open until you close them'] : isPast(d.deadline) && ['bad', `The “Apply by” time (${fmtDeadline(d.deadline)} IST) has passed. Change “Apply by” in Edit first.`],
    !elig.length && ['bad', 'No student meets the eligibility rules'],
    !(d.jd?.overview || d.jd?.responsibilities || d.description) && ['warn', 'No job description yet'],
    !(d.ctc || d.ctcText || d.stipend || roles.some((r) => r.ctc)) && ['warn', 'No pay details'],
    roles.length === 1 && ['warn', 'Only one role listed: students have nothing to choose'],
    (d.roles || []).some((r) => !r.name) && ['warn', 'A role has no name and will be dropped'],
  ].filter(Boolean);
  const blocking = mode === 'publish' && (!d.companyName || (!!d.deadline && isPast(d.deadline)));

  const title = mode === 'publish' ? 'Check and publish' : mode === 'remind' ? 'Remind eligible students' : 'Email eligible students';
  const go = async () => { setBusy(true); try { await onConfirm({ students: emStudents && mail?.connected, team: emTeam && mail?.connected && mode === 'publish', reminder: mode === 'remind' }); } finally { setBusy(false); } };
  const sendingAny = mail?.connected && (emStudents || (emTeam && mode === 'publish'));

  return <Modal size="xwide" title={title} sub={mode === 'publish' ? 'This is what eligible students will see. Nothing goes live until you confirm.' : 'The email goes from your own Google account.'} onClose={onClose}
    footer={<><button className="btn" onClick={onClose}>{mode === 'publish' ? 'Back to editing' : 'Cancel'}</button><span className="grow" />
      {mode === 'publish' ? <button className="btn primary" disabled={busy || blocking} onClick={go}><Icon n="send" />{busy ? 'Publishing…' : sendingAny ? 'Confirm, publish and email' : 'Confirm and publish'}</button>
        : <button className="btn primary" disabled={busy || !sendingAny || !toEmail.length} onClick={go}><Icon n="mail" />{busy ? 'Sending…' : `Send to ${toEmail.length} students`}</button>}</>}>
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,1.35fr) minmax(0,.9fr)', alignItems: 'start' }}>
      {/* what students see */}
      <div className="col" style={{ gap: 12 }}>
        <div className="small muted">Student view</div>
        <div className="card pad" style={{ background: 'var(--paper)' }}>
          <JDView d={d} company={st.companyOf(d)} />
          {roles.length > 0 && <div className="mt"><b>Roles</b> <span className="small muted">· {d.roleMode === 'multi' && roles.length > 1 ? `students rank up to ${+d.maxRoles || roles.length}` : 'students choose one'}</span>
            {roles.map((r) => <div key={r.id || r.name} className="list-row" style={{ padding: '7px 0' }}><div className="grow"><b className="small">{r.name}</b>{r.note && <div className="xs muted">{r.note}</div>}</div><span className="small">{r.ctc ? lpa(r.ctc) : ''}</span></div>)}</div>}
          <div className="mt"><b className="small">Who can apply</b><div className="row wrap mt8">{describeEligibility(d.eligibility).map((x) => <Chip key={x}>{x}</Chip>)}</div></div>
          {(d.questions || []).length > 0 && <div className="mt"><b className="small">Questions when applying</b>{d.questions.filter((q) => q.label).map((q) => <div key={q.id || q.label} className="small">• {q.label}{q.required ? '' : ' (optional)'}</div>)}</div>}
          <div className="mt"><b className="small">Rounds</b><div className="small muted">{stageList(d).join(' → ')}</div></div>
        </div>
      </div>
      {/* checks + email */}
      <div className="col" style={{ gap: 14 }}>
        <div className="card pad">
          <h3>Before it goes live</h3>
          <div className="list-row" style={{ padding: '6px 0' }}><Icon n="users" /><span className="grow small"><b>{elig.length}</b> students are eligible{applied.size ? `, ${applied.size} already applied` : ''}</span></div>
          {checks.length ? checks.map(([t, x]) => <div key={x} className="list-row" style={{ padding: '6px 0', alignItems: 'flex-start' }}><span style={{ color: t === 'bad' ? 'var(--bad)' : 'var(--warn)', fontWeight: 700, width: 16 }}>!</span><span className="small grow">{x}</span></div>)
            : <div className="list-row" style={{ padding: '6px 0' }}><Icon n="check" /><span className="small">Everything looks complete.</span></div>}
        </div>
        <div className="card pad">
          <h3>Email <span className="small muted" style={{ fontWeight: 400 }}>· optional</span></h3>
          {!mail ? <p className="small muted">Checking your email connection…</p>
            : !mail.connected ? <>
              <p className="small" style={{ marginTop: 0 }}>Your email is not connected, so nothing will be emailed. {mode === 'publish' ? 'You can still publish, and email students later from the opportunity’s ⋯ menu.' : ''}</p>
              <button className="btn sm" onClick={() => { onClose(); nav('/staff/settings?tab=mail'); }}><Icon n="mail" />Connect my email</button>
            </> : <>
              <p className="xs muted" style={{ marginTop: 0 }}>Sent from <b>{mail.sender}</b>. Only what you tick is sent.</p>
              <label className="check mb8"><input type="checkbox" checked={emStudents} onChange={(e) => setEmStudents(e.target.checked)} /><span>Email the <b>{toEmail.length}</b> eligible students{mode !== 'publish' && applied.size ? ' who have not applied yet' : ''}</span></label>
              {mode === 'publish' && <label className="check"><input type="checkbox" checked={emTeam} onChange={(e) => setEmTeam(e.target.checked)} /><span>Tell the team ({team.length} {team.length === 1 ? 'person' : 'people'})</span></label>}
              {(emStudents || emTeam) && <div className="note mt8" style={{ fontSize: 12.5 }}><b>Subject:</b> {mode === 'remind' ? 'Reminder: ' : 'New opportunity: '}{d.companyName}{d.role ? ` – ${d.role}` : ''}{d.deadline ? ` | apply by ${fmtDeadline(d.deadline, { short: true })}` : ''}<br />Students see the key details{roles.length ? ', the roles' : ''} and a button to open it on the portal.</div>}
              {mail.quota != null && toEmail.length > mail.quota && <p className="xs" style={{ color: 'var(--warn)' }}>Google allows about {mail.quota} more emails from your account today. The rest wait, and you can send them tomorrow from the opportunity page.</p>}
            </>}
        </div>
      </div>
    </div>
  </Modal>;
}

// After the opportunity is saved as Open: send the emails that were ticked (if any).
export async function emailAfterPublish(drive, o, st, toast) {
  if (!o || (!o.students && !o.team)) return;
  try {
    const r = await post(`drives/${drive.id}/notify`, { students: !!o.students, team: !!o.team, reminder: !!o.reminder });
    st.merge('drives', [r.drive]); toast(r.message);
  } catch (e) { toast(`Published, but the email was not sent: ${e.message}`, { bad: true }); }
}
