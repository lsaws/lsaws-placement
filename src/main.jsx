import { StrictMode, createContext, useContext, useEffect, useState, useCallback, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './styles.css';
import { applyTheme } from './lib/theme.js';
applyTheme();
import { get, post } from './lib/api.js';
import { ToastProvider, ConfirmHost, Spinner } from './ui.jsx';
import Login, { ChangePassword } from './auth/Login.jsx';

const StaffApp = lazy(() => import('./staff/StaffApp.jsx'));
const StudentApp = lazy(() => import('./student/StudentApp.jsx'));

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function applyBrand(s) {
  if (!s) return;
  if (s.accent) document.documentElement.style.setProperty('--brand', s.accent);
  document.title = s.portalName || `${s.shortName || 'Placement'} ${s.unit || 'Placement Cell'}`;
  const ico = s.icon || s.logo;
  if (ico) { let l = document.querySelector('link[rel="icon"]'); if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); } if (l.href !== ico) { l.removeAttribute('type'); l.href = ico; } }
  const m = document.querySelector('meta[name="theme-color"]'); if (m && s.accent) m.content = s.accent;
}

function App() {
  const [cfg, setCfg] = useState(null);
  const [user, setUser] = useState(undefined);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([get('auth/config'), get('auth/me')]);
      setCfg(c); applyBrand(c.settings); setUser(m.user || null);
    } catch (e) { setErr(e.message); setUser(null); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (user) { try { sessionStorage.removeItem('lsp.next'); } catch { /* ignore */ } } }, [user]);
  useEffect(() => { const f = () => setUser(null); window.addEventListener('signed-out', f); return () => window.removeEventListener('signed-out', f); }, []);
  const signOut = async () => { try { await post('auth/logout'); } catch { /* ignore */ } setUser(null); };
  if (user === undefined) return <Spinner />;
  if (err && !cfg) return <div className="center"><div className="card pad" style={{ maxWidth: 520 }}><h3>The app could not reach its server</h3><p className="muted">{err}</p><button className="btn primary" onClick={() => location.reload()}>Try again</button></div></div>;
  const ctx = { cfg, setCfg, user, setUser, signOut, reload: load };
  // A shared link (e.g. /student/opportunities/abc) opened while signed out returns there after sign-in.
  const want = (() => { try { return sessionStorage.getItem('lsp.next') || ''; } catch { return ''; } })();
  const home = !user ? '/login' : user.role === 'student' ? (want.startsWith('/student/') ? want : '/student') : (want.startsWith('/staff/') ? want : '/staff');
  const toLogin = () => { try { const p = location.pathname; if (/^\/(student|staff)\/./.test(p)) sessionStorage.setItem('lsp.next', p); } catch { /* ignore */ } return <Navigate to="/login" replace />; };

  return <AuthCtx.Provider value={ctx}>
    {user?.mustChange ? <ChangePassword forced /> :
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to={home} replace /> : <Login />} />
          <Route path="/staff/*" element={user && user.role !== 'student' ? <StaffApp /> : !user ? toLogin() : <Navigate to={home} replace />} />
          <Route path="/student/*" element={user?.role === 'student' ? <StudentApp /> : !user ? toLogin() : <Navigate to={home} replace />} />
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </Suspense>}
  </AuthCtx.Provider>;
}

createRoot(document.getElementById('root')).render(
  <StrictMode><BrowserRouter><ToastProvider><App /><ConfirmHost /></ToastProvider></BrowserRouter></StrictMode>,
);
