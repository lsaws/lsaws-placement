import { Fragment, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Drawer, Tabs, Chip, Icon, Menu, Empty, Rail, StageChip, Track, Modal, Field, useToast, confirm } from '../ui.jsx';
import { ProfileForm, ProfileView } from '../components/ProfileForm.jsx';
import { STATUS_TONE } from './Students.jsx';
import { fullName, profileCompleteness, FIELD } from '../../shared/fields.js';
import { PLACEMENT_STATUS } from '../../shared/stages.js';
import { checkEligibility } from '../../shared/eligibility.js';
import { patch, post, del } from '../lib/api.js';
import { fmtDate, fmtDT, lpa, copy } from '../lib/format.js';
import { useNavigate } from 'react-router-dom';

export default function StudentDrawer({ id, onClose }) {
  const st = useStore();
  const s = st.sById.get(id);
  const toast = useToast();
  const nav = useNavigate();
  const [tab, setTab] = useState('profile');
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [temp, setTemp] = useState(null);
  if (!s) return null;
  const apps = st.appsByStudent.get(id) || [];
  const offers = st.offersByStudent.get(id) || [];
  const acct = st.accounts[id];
  const comp = profileCompleteness(s);
  const W = st.canWrite;

  const save = async (body, msg = 'Saved') => {
    setBusy(true);
    try { const r = await patch(`students/${id}`, body); st.merge('students', [r.student]); toast(msg); return true; } catch (e) { toast(e.message, { bad: true }); return false; } finally { setBusy(false); }
  };
  const reset = async () => {
    if (!s.email) return toast('Add an email to this student first', { bad: true });
    if (!(await confirm({ title: 'Reset password?', body: `A temporary password is created for ${s.email}. Share it with the student; they must choose a new one when they sign in.`, ok: 'Reset password' }))) return;
    try { const r = await post(`students/${id}/reset-password`); setTemp(r); st.set({ accounts: { ...st.accounts, [id]: { ...(acct || {}), password: true, active: true } } }); } catch (e) { toast(e.message, { bad: true }); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${fullName(s)}?`, body: 'The student, their applications, offers and login are deleted. This cannot be undone.', danger: true, ok: 'Delete student', typeToConfirm: s.regNo }))) return;
    try { await del(`students/${id}`); st.remove('students', [id]); st.remove('apps', apps.map((a) => a.id)); st.remove('offers', offers.map((o) => o.id)); toast('Student deleted'); onClose(); } catch (e) { toast(e.message, { bad: true }); }
  };
  const addNote = async () => {
    try { const r = await post(`students/${id}/note`, { text: note }); st.merge('students', [r.student]); setNote(''); } catch (e) { toast(e.message, { bad: true }); }
  };
  const eligibleOpen = st.drives.filter((d) => d.status === 'Open' && !apps.some((a) => a.driveId === d.id) && checkEligibility(s, d.eligibility, { offers: st.activeOfferCount(id), drive: d }).ok);

  const head = <>
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div className="grow">
        <h2 className="serif" style={{ fontSize: 22 }}>{fullName(s) || s.regNo}</h2>
        <div className="small muted">{s.regNo}{s.collegeId ? ` · ${s.collegeId}` : ''} · {s.course || 'Programme not set'}{s.spec1 ? ` · ${s.spec1}${s.spec2 ? ' / ' + s.spec2 : ''}` : ''}{s.batch ? ` · ${s.batch}` : ''}</div>
        <div className="row wrap mt8">
          <Chip tone={STATUS_TONE[s.placementStatus || 'Unplaced']}>{s.placementStatus || 'Unplaced'}</Chip>
          {s.locked ? <Chip tone="brand"><Icon n="lock" size={12} />Locked</Chip> : <Chip><Icon n="unlock" size={12} />Student can edit</Chip>}
          {s.verified ? <Chip tone="ok">Verified</Chip> : <Chip tone="warn">Not verified</Chip>}
          <Chip tone={acct?.password ? 'ok' : ''}>{acct ? (acct.active ? (acct.password ? 'Account active' : 'Google sign-in only') : 'Account switched off') : 'Not signed in yet'}</Chip>
          <Chip tone={comp.pct === 100 ? 'ok' : 'warn'}>Profile {comp.pct}%</Chip>
        </div>
      </div>
      {W && <button className="btn" disabled={busy} onClick={() => save({ locked: !s.locked }, s.locked ? 'Profile unlocked' : 'Profile locked')}><Icon n={s.locked ? 'unlock' : 'lock'} />{s.locked ? 'Unlock' : 'Lock'}</button>}
      {W && <Menu items={[
        { label: s.verified ? 'Mark not verified' : 'Mark verified', icon: 'check', fn: () => save({ verified: !s.verified }) },
        { label: 'Reset password', icon: 'key', fn: reset },
        acct && { label: acct.active ? 'Switch off login' : 'Switch on login', icon: 'shield', fn: async () => { try { await post(`students/${id}/account`, { active: !acct.active }); st.set({ accounts: { ...st.accounts, [id]: { ...acct, active: !acct.active } } }); toast('Updated'); } catch (e) { toast(e.message, { bad: true }); } } },
        st.isAdmin && { label: 'Delete student', icon: 'trash', danger: true, fn: remove },
      ]} />}
      <button className="btn ghost icon" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
    </div>
    <Tabs value={tab} onChange={(t) => { setTab(t); setEdit(null); }} tabs={[{ k: 'profile', l: 'Profile' }, { k: 'apps', l: 'Applications', n: apps.length }, { k: 'offers', l: 'Offers', n: offers.length }, { k: 'notes', l: 'Notes', n: (s.notes || []).length }, { k: 'activity', l: 'Changes' }]} />
  </>;

  return <Drawer onClose={onClose} head={head}>
    {tab === 'profile' && (edit ? <>
      <ProfileForm value={edit} onChange={setEdit} structure={st.settings.structure} />
      <div className="row mt" style={{ position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '12px 0' }}><button className="btn primary" disabled={busy} onClick={async () => { if (await save(edit)) setEdit(null); }}>Save profile</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
    </> : <>
      <div className="row wrap mb">
        {W && <button className="btn" onClick={() => setEdit({ ...s })}><Icon n="edit" />Edit profile</button>}
        {W && <select className="select" style={{ width: 'auto' }} value={s.placementStatus || 'Unplaced'} onChange={(e) => save({ placementStatus: e.target.value }, 'Status updated')} aria-label="Placement status">{PLACEMENT_STATUS.map((x) => <option key={x}>{x}</option>)}</select>}
        {s.resumeUrl && <a className="btn" href={s.resumeUrl} target="_blank" rel="noreferrer"><Icon n="file" />Resume</a>}
        {s.email && <button className="btn ghost" onClick={() => { copy(s.email); toast('Email copied'); }}><Icon n="copy" />Copy email</button>}
      </div>
      {comp.missing.length > 0 && <div className="note warn mb">Missing: {comp.missing.join(', ')}</div>}
      {eligibleOpen.length > 0 && <div className="note mb">Eligible for {eligibleOpen.length} open {eligibleOpen.length === 1 ? 'opportunity' : 'opportunities'} not yet applied: {eligibleOpen.slice(0, 4).map((d) => d.companyName).join(', ')}{eligibleOpen.length > 4 ? '…' : ''}</div>}
      <ProfileView value={s} hideSensitive={st.me.role === 'viewer'} />
    </>)}

    {tab === 'apps' && (apps.length ? <div className="col" style={{ gap: 12 }}>{apps.sort((a, b) => String(b.created).localeCompare(String(a.created))).map((a) => {
      const d = st.dById.get(a.driveId); if (!d) return null;
      return <div key={a.id} className="card pad">
        <div className="row"><div className="grow"><b className="serif" style={{ fontSize: 16 }}>{d.companyName}</b><div className="small muted">{d.role || d.title} · applied {fmtDate(a.created)} · {a.source === 'student' ? 'by student' : a.source === 'import' ? 'imported' : 'added by team'}</div></div><StageChip drive={d} stage={a.stage} /><button className="btn sm" onClick={() => nav(`/staff/opportunities/${d.id}`)}>Open</button></div>
        <div className="mt8"><Rail drive={d} stage={a.stage} history={a.history} /></div>
        <details className="mt8"><summary className="small" style={{ cursor: 'pointer' }}>Timeline{Object.keys(a.answers || {}).length ? ' and answers' : ''}</summary>
          <div className="grid2 mt8"><Track drive={d} app={a} />
            {Object.keys(a.answers || {}).length > 0 && <dl className="kv" style={{ gridTemplateColumns: '1fr 1fr' }}>{Object.entries(a.answers).map(([k, v]) => <Fragment key={k}><dt>{(d.questions || []).find((q) => q.id === k)?.label || k}</dt><dd>{String(v)}</dd></Fragment>)}</dl>}
          </div></details>
      </div>;
    })}</div> : <Empty title="No applications yet">When this student applies, or you add them to an opportunity, it shows here.</Empty>)}

    {tab === 'offers' && (offers.length ? <div className="card"><table className="tbl"><thead><tr><th>Company</th><th>Role</th><th className="num">CTC</th><th>Date</th><th>Status</th></tr></thead><tbody>{offers.map((o) => <tr key={o.id}><td><b>{o.company}</b></td><td>{o.role}</td><td className="num">{lpa(o.ctc)}</td><td>{fmtDate(o.offerDate)}</td><td><Chip tone={o.status === 'Declined' || o.status === 'Revoked' ? 'bad' : 'ok'}>{o.status}</Chip>{o.letter && <a className="small" style={{ marginLeft: 8 }} href={o.letter} target="_blank" rel="noreferrer">Letter</a>}</td></tr>)}</tbody></table></div> : <Empty title="No offers">Offers are created when a candidate reaches “Selected”, or from the Offers page.</Empty>)}

    {tab === 'notes' && <>
      {W && <div className="card pad mb"><textarea className="textarea" placeholder="Add a private note for the placement team (counselling, follow-ups, behaviour in drives…)" value={note} onChange={(e) => setNote(e.target.value)} /><div className="row mt8"><button className="btn primary" disabled={!note.trim()} onClick={addNote}>Add note</button><span className="xs muted">Students never see notes.</span></div></div>}
      {(s.notes || []).map((n) => <div key={n.id} className="list-row" style={{ alignItems: 'flex-start' }}><div className="grow"><div className="prose">{n.text}</div><div className="xs muted mt8">{n.by} · {fmtDT(n.at)}</div></div></div>)}
      {!(s.notes || []).length && <Empty title="No notes yet" />}
    </>}

    {tab === 'activity' && <>
      {(s.history || []).length ? (s.history || []).map((h, i) => <div key={i} className="list-row"><div className="grow"><b>{h.by === 'student' ? 'Student edited' : 'Edited'}</b> <span className="muted">{h.fields?.map((k) => FIELD[k]?.label || k).join(', ') || 'no changes'}</span></div><span className="xs muted">{fmtDT(h.at)}</span></div>) : <Empty title="No self-edits recorded">Changes the student makes to their profile are listed here. Edits by the team are in Settings → Audit log.</Empty>}
      <p className="xs muted mt">Created {fmtDT(s.created)} · Source: {s.source || 'manual'} · Last updated {fmtDT(s.updated)}</p>
    </>}

    {temp && <Modal title="Temporary password" onClose={() => setTemp(null)} footer={<button className="btn primary" onClick={() => setTemp(null)}>Done</button>}>
      <p>Share this with the student. It works once; they choose their own password straight after signing in.</p>
      <Field label="Email"><input className="input" readOnly value={temp.email} /></Field>
      <Field label="Temporary password" style={{ marginTop: 10 }}><div className="row"><input className="input tnum" readOnly value={temp.tempPassword} /><button className="btn" onClick={() => { copy(`Email: ${temp.email}\nTemporary password: ${temp.tempPassword}\nSign in at ${location.origin}`); toast('Copied'); }}><Icon n="copy" />Copy</button></div></Field>
    </Modal>}
  </Drawer>;
}
