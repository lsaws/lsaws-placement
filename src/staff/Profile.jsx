import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, PageHead } from './StaffApp.jsx';
import { useAuth } from '../main.jsx';
import { Field, Chip, Icon, useToast } from '../ui.jsx';
import { put as apiPut, get } from '../lib/api.js';
import { initials } from '../lib/format.js';
import { ThemeCard, SecurityCard } from '../components/AccountCards.jsx';

const ROLE = { admin: 'Placement head', officer: 'Placement team', viewer: 'View only' };

// A team member's own page: details, appearance, sign-in & security, email connection
export default function Profile() {
  const st = useStore(); const { user, setUser } = useAuth(); const toast = useToast(); const nav = useNavigate();
  const mine = (st.team || []).find((t) => t.email === user.email) || {};
  const [f, setF] = useState({ name: user.name || '', designation: mine.designation || '', phone: mine.phone || '' });
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState(null);
  useEffect(() => { if (st.canWrite) get('mail').then(setMail).catch(() => {}); }, [st.canWrite]);
  const dirty = f.name !== (user.name || '') || f.designation !== (mine.designation || '') || f.phone !== (mine.phone || '');
  const save = async () => {
    setBusy(true);
    try {
      const r = await apiPut('auth/profile', f);
      setUser({ ...user, name: r.user.name });
      st.set({ team: (st.team || []).map((t) => (t.email === user.email ? { ...t, name: r.user.name, ...r.profile } : t)) });
      toast('Profile saved');
    } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  return <>
    <PageHead title="My profile" sub="Your details on the portal, how it looks for you, and your sign-in." />
    <div className="grid2" style={{ alignItems: 'start' }}>
      <div className="col" style={{ gap: 16 }}>
        <div className="card pad">
          <div className="row" style={{ gap: 14, marginBottom: 14 }}>
            <span className="pav" style={{ width: 52, height: 52, fontSize: 17 }}>{initials(f.name || user.email)}</span>
            <div style={{ minWidth: 0 }}><b style={{ fontSize: 17 }}>{f.name || user.email}</b><div className="small muted">{[f.designation, st.settings.unit].filter(Boolean).join(' · ')}</div><div className="mt8"><Chip tone="info">{ROLE[user.role] || user.role}</Chip></div></div>
          </div>
          <div className="form-grid">
            <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Designation" hint="e.g. Placement Officer"><input className="input" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} /></Field>
            <Field label="Phone"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Email" hint="Ask the placement head to change it"><input className="input" value={user.email} disabled /></Field>
          </div>
          <div className="row mt"><span className="grow" /><button className="btn primary" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></div>
        </div>
        <SecurityCard />
      </div>
      <div className="col" style={{ gap: 16 }}>
        <ThemeCard />
        {st.canWrite && <div className="card pad">
          <h3>Google account</h3>
          {mail?.connected ? <p className="small" style={{ margin: 0 }}>Connected as <b>{mail.sender}</b>. Opportunity emails go from this account{mail.forms ? ', and Google Forms are created in its Drive.' : '. Update the script to create Google Forms from the portal.'}</p>
            : <p className="small" style={{ margin: 0 }}>Not connected. Connect it to email eligible students when you publish and to create opportunity Google Forms with one click.</p>}
          <button className="btn sm mt" onClick={() => nav('/staff/settings?tab=mail')}><Icon n="link" />{mail?.connected ? 'Manage' : 'Connect my Google account'}</button>
        </div>}
      </div>
    </div>
  </>;
}
