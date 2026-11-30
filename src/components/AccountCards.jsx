import { useState } from 'react';
import { useAuth } from '../main.jsx';
import { ChangePassword } from '../auth/Login.jsx';
import { Icon, Modal, Clock, confirm } from '../ui.jsx';
import { getTheme, setTheme } from '../lib/theme.js';
import { fmtDT } from '../lib/format.js';

// Appearance: light / dark / follow the device (saved on this device)
export function ThemeCard() {
  const [t, setT] = useState(getTheme());
  const pick = (v) => { setTheme(v); setT(v); };
  const opts = [
    { k: 'light', l: 'Light', sw: ['#FFFFFF', '#F6F7F9'] },
    { k: 'dark', l: 'Dark', sw: ['#16181D', '#0E1014'] },
    { k: 'system', l: 'Match my device', sw: ['#FFFFFF', '#0E1014'] },
  ];
  return <div className="card pad">
    <h3>Appearance</h3>
    <div className="theme-pick" role="radiogroup" aria-label="Theme">{opts.map((o) => <button key={o.k} type="button" role="radio" aria-checked={t === o.k} className={t === o.k ? 'on' : ''} onClick={() => pick(o.k)}>
      <span className="sw" aria-hidden="true"><i style={{ background: o.sw[0] }} /><i style={{ background: o.sw[1] }} /></span><b>{o.l}</b>
    </button>)}</div>
    <p className="xs muted" style={{ margin: '10px 0 0' }}>Saved on this device. Colours for the whole portal are set by the placement head in Settings.</p>
  </div>;
}

// Sign-in & security: password and sign out (moved here from the sidebar)
export function SecurityCard({ extra }) {
  const { user, signOut } = useAuth();
  const [pw, setPw] = useState(false);
  return <div className="card pad">
    <h3>Sign-in and security</h3>
    <dl className="kv" style={{ gridTemplateColumns: '140px 1fr', margin: 0 }}>
      <dt>Signed in as</dt><dd>{user.email}</dd>
      <dt>Password</dt><dd>{user.hasPassword === false ? 'Not set (you sign in with Google)' : 'Set'}</dd>
      {user.lastLogin && <><dt>Last sign-in</dt><dd>{fmtDT(user.lastLogin)}</dd></>}
      <dt>Time zone</dt><dd className="row" style={{ gap: 8 }}><span>India Standard Time</span><Clock compact /></dd>
    </dl>
    <div className="row wrap mt" style={{ gap: 8 }}>
      <button className="btn" onClick={() => setPw(true)}><Icon n="key" />{user.hasPassword === false ? 'Set a password' : 'Change password'}</button>
      {extra}
      <span className="grow" />
      <button className="btn danger" onClick={async () => { if (await confirm({ title: 'Sign out?', body: 'You will need your password or Google to sign in again on this device.', ok: 'Sign out' })) signOut(); }}><Icon n="out" />Sign out</button>
    </div>
    {pw && <Modal title={user.hasPassword === false ? 'Set a password' : 'Change password'} onClose={() => setPw(false)}><ChangePassword onDone={() => setPw(false)} /></Modal>}
  </div>;
}
