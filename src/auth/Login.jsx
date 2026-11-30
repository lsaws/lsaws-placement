import { useEffect, useRef, useState } from 'react';
import { post } from '../lib/api.js';
import { useAuth } from '../main.jsx';
import { Field, Seg, Img, useToast } from '../ui.jsx';
import { APP_VERSION } from '../version.js';

function GoogleButton({ clientId, onCredential }) {
  const ref = useRef();
  useEffect(() => {
    if (!clientId) return;
    const render = () => {
      if (!window.google?.accounts?.id || !ref.current) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential), ux_mode: 'popup' });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 360, text: 'continue_with' });
    };
    if (window.google?.accounts?.id) render();
    else {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = render;
      document.head.appendChild(s);
    }
  }, [clientId, onCredential]);
  if (!clientId) return null;
  return <><div ref={ref} style={{ minHeight: 44, display: 'flex', justifyContent: 'center' }} /><div className="row" style={{ margin: '14px 0' }}><hr className="grow" style={{ border: 0, borderTop: '1px solid var(--rule)' }} /><span className="xs muted">or use your password</span><hr className="grow" style={{ border: 0, borderTop: '1px solid var(--rule)' }} /></div></>;
}

export default function Login() {
  const { cfg, setUser } = useAuth();
  const s = cfg?.settings || {};
  const [mode, setMode] = useState(cfg?.needsSetup && cfg?.setupEnabled ? 'setup' : 'signin');
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const run = async (fn) => { setErr(''); setBusy(true); try { const r = await fn(); setUser(r.user); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const google = (credential) => run(() => post('auth/google', { credential }));
  const submit = (e) => {
    e.preventDefault();
    if (mode === 'signin') run(() => post('auth/login', { email: f.email, password: f.password }));
    if (mode === 'activate') { if (f.password !== f.password2) return setErr('The two passwords do not match'); run(() => post('auth/activate', { email: f.email, regNo: f.regNo, mobile: f.mobile, password: f.password })); }
    if (mode === 'setup') { if (f.password !== f.password2) return setErr('The two passwords do not match'); run(() => post('auth/setup', f)); }
  };
  const modes = [{ k: 'signin', l: 'Sign in' }, { k: 'activate', l: 'First-time student' }];
  if (cfg?.needsSetup && cfg?.setupEnabled) modes.push({ k: 'setup', l: 'Set up admin' });
  return <div className="auth">
    <section className={`auth-art ${s.loginImage ? 'photo' : ''}`} style={s.loginImage ? { backgroundImage: `url("${s.loginImage}")` } : undefined}>
      <div>
        <Img src={s.logo} alt={s.orgName} style={{ height: 64, maxWidth: 280, objectFit: 'contain', background: '#fff', borderRadius: 10, padding: '8px 12px' }} fallback={<div className="row" style={{ gap: 12 }}><span className="mark light" style={{ width: 44, height: 44 }}><span className="mark-txt">{(s.shortName || 'PC').slice(0, 4)}</span></span><b style={{ font: '600 17px var(--serif)' }}>{s.orgName}</b></div>} />
        <div style={{ fontSize: 17, fontWeight: 700, marginTop: 14, letterSpacing: '-.01em' }}>{s.portalName || `${s.shortName} ${s.unit}`}</div>
        <div style={{ opacity: .85, fontSize: 13, marginTop: 2 }}>{s.orgName} · {s.unit}</div>
      </div>
      <div>
        <h1>Every opportunity, every round, one record.</h1>
        <div className="rails" aria-hidden="true">
          {[5, 3, 7, 4].map((n, k) => <div key={k}>{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div>)}
        </div>
        <p>Students apply to placement opportunities and follow each selection round. The placement team keeps the master record, the drives and the offers in one place.</p>
      </div>
      <div style={{ fontSize: 12, opacity: .8 }}>{s.address ? `${s.address} · ` : ''}Built by LSAWS · v{APP_VERSION} · <a href={s.sourceUrl || 'https://github.com/lsaws/lsaws-placement'} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Source code</a></div>
    </section>
    <section className="auth-form">
      <form className="auth-box" onSubmit={submit}>
        <h2>{mode === 'signin' ? 'Sign in' : mode === 'activate' ? 'Activate your student account' : 'Create the admin account'}</h2>
        <p className="muted" style={{ marginTop: 0 }}>{mode === 'signin' ? 'Students and placement team use the same page.' : mode === 'activate' ? 'Use the email, register number and mobile number you gave the college. Then choose a password.' : 'One-time setup for the placement head. You need the setup key from the deployment.'}</p>
        <div className="mb"><Seg items={modes} value={mode} onChange={(m) => { setMode(m); setErr(''); }} /></div>
        {mode === 'signin' && <GoogleButton clientId={cfg?.googleClientId} onCredential={google} />}
        <div className="col" style={{ gap: 12 }}>
          {mode === 'setup' && <><Field label="Setup key" req><input className="input" type="password" value={f.setupKey || ''} onChange={set('setupKey')} required autoComplete="off" /></Field><Field label="Your name" req><input className="input" value={f.name || ''} onChange={set('name')} required /></Field></>}
          <Field label={mode === 'signin' ? 'Email' : 'Registered email'} req><input className="input" type="email" value={f.email || ''} onChange={set('email')} required autoComplete="email" /></Field>
          {mode === 'activate' && <><Field label="University register number" req><input className="input" value={f.regNo || ''} onChange={set('regNo')} required placeholder="As printed on your college ID / marks card" /></Field><Field label="Mobile number" req><input className="input" inputMode="numeric" value={f.mobile || ''} onChange={set('mobile')} required /></Field></>}
          <Field label={mode === 'signin' ? 'Password' : 'New password'} req hint={mode !== 'signin' ? 'At least 8 characters' : undefined}><input className="input" type="password" value={f.password || ''} onChange={set('password')} required autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} /></Field>
          {mode !== 'signin' && <Field label="Repeat password" req><input className="input" type="password" value={f.password2 || ''} onChange={set('password2')} required autoComplete="new-password" /></Field>}
          {err && <div className="note bad" role="alert">{err}</div>}
          <button className="btn primary" style={{ height: 40, justifyContent: 'center' }} disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'activate' ? 'Activate and sign in' : 'Create admin and sign in'}</button>
          {mode === 'signin' && <p className="xs muted" style={{ margin: 0 }}>Forgot your password? Ask the placement cell to reset it. They will give you a temporary password.</p>}
        </div>
      </form>
    </section>
  </div>;
}

export function ChangePassword({ forced, onDone }) {
  const { setUser, user, signOut } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (f.next !== f.next2) return setErr('The two passwords do not match');
    setBusy(true);
    try { await post('auth/password', { current: f.current, next: f.next }); toast('Password changed'); setUser({ ...user, mustChange: false }); onDone?.(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const body = <form className="col" style={{ gap: 12 }} onSubmit={submit}>
    {!forced && <Field label="Current password"><input className="input" type="password" value={f.current || ''} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" /></Field>}
    <Field label="New password" req hint="At least 8 characters"><input className="input" type="password" value={f.next || ''} onChange={(e) => setF({ ...f, next: e.target.value })} required autoComplete="new-password" /></Field>
    <Field label="Repeat new password" req><input className="input" type="password" value={f.next2 || ''} onChange={(e) => setF({ ...f, next2: e.target.value })} required autoComplete="new-password" /></Field>
    {err && <div className="note bad">{err}</div>}
    <div className="row"><button className="btn primary" disabled={busy}>Save new password</button>{forced && <button type="button" className="btn ghost" onClick={signOut}>Sign out</button>}</div>
  </form>;
  if (!forced) return body;
  return <div className="center"><div className="card pad" style={{ width: 'min(420px, 92vw)' }}><h3>Choose a new password</h3><p className="muted" style={{ marginTop: -6 }}>You signed in with a temporary password. Set your own to continue.</p>{body}</div></div>;
}
