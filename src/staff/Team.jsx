import { useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Modal, Field, useToast, confirm, Menu, Person } from '../ui.jsx';
import { post, patch, del } from '../lib/api.js';
import { fmtDT, copy } from '../lib/format.js';

const ROLES = { admin: ['Placement head', 'Everything, including team access, settings, deleting records and backups'], officer: ['Placement team', 'Students, opportunities, rounds, offers, imports and exports'], viewer: ['View only', 'Management or faculty: sees everything except private ID numbers; cannot change anything'] };

export default function Team() {
  const st = useStore(); const toast = useToast();
  const [add, setAdd] = useState(null);
  const [temp, setTemp] = useState(null);
  const upd = async (u, body, msg) => { try { const r = await patch(`team/${encodeURIComponent(u.email)}`, body); if (r.tempPassword) setTemp({ email: u.email, pw: r.tempPassword }); await st.reload(); toast(msg); } catch (e) { toast(e.message, { bad: true }); } };
  const create = async () => { try { const r = await post('team', add); setTemp({ email: add.email, pw: r.tempPassword }); setAdd(null); st.reload(); } catch (e) { toast(e.message, { bad: true }); } };
  return <>
    <PageHead title="Team & access" sub="People who can sign in to the placement side. Students sign in with their own registered email; they are not listed here."><button className="btn primary" onClick={() => setAdd({ role: 'officer' })}><Icon n="plus" />Add person</button></PageHead>
    <div className="card"><table className="tbl"><thead><tr><th>Person</th><th>Access</th><th>Status</th><th>Last sign-in</th><th /></tr></thead><tbody>
      {st.team.map((u) => <tr key={u.email}><td><Person name={u.name || u.email} sub={[u.designation, u.email, u.phone].filter(Boolean).join(' · ')} /></td><td>{ROLES[u.role]?.[0] || u.role}</td><td><Chip tone={u.status === 'active' ? 'ok' : 'bad'}>{u.status === 'active' ? 'Active' : 'Switched off'}</Chip>{u.mustChange && <span className="xs muted" style={{ marginLeft: 6 }}>temporary password</span>}</td><td className="small">{fmtDT(u.lastLogin)}</td>
        <td className="right">{u.email !== st.me.email && <Menu items={[
          ...Object.keys(ROLES).filter((r) => r !== u.role).map((r) => ({ label: `Make ${ROLES[r][0].toLowerCase()}`, icon: 'shield', fn: () => upd(u, { role: r }, 'Access changed') })),
          { label: 'Reset password', icon: 'key', fn: () => upd(u, { resetPassword: true }, 'Password reset') },
          { label: u.status === 'active' ? 'Switch off' : 'Switch on', icon: 'lock', fn: () => upd(u, { status: u.status === 'active' ? 'disabled' : 'active' }, 'Updated') },
          { label: 'Remove', icon: 'trash', danger: true, fn: async () => { if (await confirm({ title: `Remove ${u.email}?`, body: 'They lose access immediately. Records they created stay.', danger: true, ok: 'Remove' })) { await del(`team/${encodeURIComponent(u.email)}`); st.reload(); } } },
        ]} />}</td></tr>)}
    </tbody></table></div>
    <div className="grid3 mt">{Object.entries(ROLES).map(([k, [l, d]]) => <div key={k} className="card pad"><b>{l}</b><p className="small muted" style={{ margin: '4px 0 0' }}>{d}</p></div>)}</div>
    {add && <Modal title="Add person" sub="They get a temporary password to change at first sign-in. If Google sign-in is set up, they can also use that with the same email." onClose={() => setAdd(null)} footer={<><button className="btn" onClick={() => setAdd(null)}>Cancel</button><button className="btn primary" disabled={!add.email} onClick={create}>Add and create password</button></>}>
      <div className="col" style={{ gap: 12 }}>
        <Field label="Name"><input className="input" value={add.name || ''} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
        <Field label="Email" req><input className="input" type="email" value={add.email || ''} onChange={(e) => setAdd({ ...add, email: e.target.value })} /></Field>
        <Field label="Access">{Object.entries(ROLES).map(([k, [l, d]]) => <label key={k} className="check" style={{ alignItems: 'flex-start', marginBottom: 6 }}><input type="radio" checked={add.role === k} onChange={() => setAdd({ ...add, role: k })} style={{ marginTop: 3 }} /><span><b>{l}</b><div className="xs muted">{d}</div></span></label>)}</Field>
      </div>
    </Modal>}
    {temp && <Modal title="Temporary password" onClose={() => setTemp(null)} footer={<button className="btn primary" onClick={() => setTemp(null)}>Done</button>}>
      <p>Share these sign-in details. The password must be changed at first sign-in.</p>
      <div className="row"><input className="input tnum" readOnly value={`${temp.email}  /  ${temp.pw}`} /><button className="btn" onClick={() => { copy(`Sign in at ${location.origin}\nEmail: ${temp.email}\nTemporary password: ${temp.pw}`); toast('Copied'); }}><Icon n="copy" />Copy</button></div>
    </Modal>}
  </>;
}
