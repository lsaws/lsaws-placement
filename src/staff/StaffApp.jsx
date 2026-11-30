import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { loadAll } from '../lib/loadAll.js';
import { useAuth, applyBrand } from '../main.jsx';
import { Icon, Spinner, Modal, BrandMark, CompanyLogo, useToast, Clock } from '../ui.jsx';
import { initials } from '../lib/format.js';
import { ACTIVE_OFFER } from '../../shared/stages.js';
import { fullName } from '../../shared/fields.js';
import { batchNames } from '../../shared/structure.js';
import { ChangePassword } from '../auth/Login.jsx';
import Dashboard from './Dashboard.jsx';
import Students from './Students.jsx';
import Drives from './Drives.jsx';
import DriveDetail from './DriveDetail.jsx';
import Companies from './Companies.jsx';
import Offers from './Offers.jsx';
import Reports from './Reports.jsx';
import Requests from './Requests.jsx';
import Notices from './Notices.jsx';
import Team from './Team.jsx';
import Settings from './Settings.jsx';
import Structure from './Structure.jsx';
import Schedule from './Schedule.jsx';
import DataHealth from './DataHealth.jsx';
import StudentDrawer from './StudentDrawer.jsx';
import { APP_VERSION } from '../version.js';
import Profile from './Profile.jsx';

const Store = createContext(null);
export const useStore = () => useContext(Store);

const byId = (l) => new Map(l.map((x) => [x.id, x]));
const group = (l, k) => { const m = new Map(); for (const x of l) { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); } return m; };
const SCOPE_KEY = 'lsp.scope', SIDE_KEY = 'lsp.side';

export default function StaffApp() {
  const { user, signOut, cfg, setCfg } = useAuth();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [prog, setProg] = useState(null);
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDE_KEY) === '1');
  const [scope, setScopeState] = useState(() => localStorage.getItem(SCOPE_KEY) ?? '__current');
  const [pw, setPw] = useState(false);
  const [palette, setPalette] = useState(false);
  const [openStudent, setOpenStudent] = useState(null);
  const loaded = useRef(0);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname]);
  const mainRef = useRef();
  useEffect(() => { mainRef.current?.scrollTo(0, 0); }, [loc.pathname]);

  const load = useCallback(async (quiet) => {
    try { const r = await loadAll((n, t) => !quiet && setProg({ n, t })); setD(r); applyBrand(r.settings); loaded.current = Date.now(); } catch (e) { if (!quiet) setErr(e.message); } finally { setProg(null); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // keep data fresh when several people work at once: refetch on returning to the tab (at most once a minute)
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible' && Date.now() - loaded.current > 60000) load(true); };
    document.addEventListener('visibilitychange', f); window.addEventListener('focus', f);
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f); };
  }, [load]);
  useEffect(() => {
    const k = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
      if (e.key === '[' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) toggleSide();
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  const toggleSide = () => setCollapsed((c) => { localStorage.setItem(SIDE_KEY, c ? '0' : '1'); return !c; });
  const setScope = (v) => { setScopeState(v); localStorage.setItem(SCOPE_KEY, v); };

  const api = useMemo(() => ({
    merge: (key, recs) => setD((s) => { if (!recs?.length) return s; const m = new Map(s[key].map((x) => [x.id, x])); recs.forEach((r) => m.set(r.id, { ...(m.get(r.id) || {}), ...r })); return { ...s, [key]: [...m.values()] }; }),
    remove: (key, ids) => setD((s) => { const set = new Set(ids); return { ...s, [key]: s[key].filter((x) => !set.has(x.id)) }; }),
    replace: (key, list) => list && setD((s) => ({ ...s, [key]: list })),
    set: (patch) => setD((s) => ({ ...s, ...patch })),
    reload: () => load(),
    openStudent: (id) => setOpenStudent(id),
  }), [load]);

  const derived = useMemo(() => {
    if (!d) return null;
    const batchesAll = batchNames(d.settings.structure);
    const scopeBatch = scope === '__current' ? (d.settings.currentBatch || '') : scope === '__all' ? '' : scope;
    const students = scopeBatch ? d.students.filter((s) => s.batch === scopeBatch) : d.students;
    const sIds = new Set(students.map((s) => s.id));
    const drives = scopeBatch ? d.drives.filter((x) => !x.eligibility?.batches?.length || x.eligibility.batches.includes(scopeBatch) || (d.apps.some((a) => a.driveId === x.id && sIds.has(a.studentId)))) : d.drives;
    const activeOffers = d.offers.filter((o) => ACTIVE_OFFER.includes(o.status));
    const activeBy = new Map(); activeOffers.forEach((o) => activeBy.set(o.studentId, (activeBy.get(o.studentId) || 0) + 1));
    return {
      allStudents: d.students, allDrives: d.drives, students, drives, scopeBatch, batchesAll,
      sById: byId(d.students), dById: byId(d.drives), cById: byId(d.companies),
      appsByDrive: group(d.apps, 'driveId'), appsByStudent: group(d.apps, 'studentId'),
      offersByStudent: group(d.offers, 'studentId'), activeOfferCount: (sid) => activeBy.get(sid) || 0,
      companyOf: (drive) => (drive?.companyId && d.companies.find((c) => c.id === drive.companyId)) || d.companies.find((c) => c.name === drive?.companyName) || null,
      canWrite: ['admin', 'officer'].includes(user.role), isAdmin: user.role === 'admin',
    };
  }, [d, user.role, scope]);

  if (err) return <div className="center"><div className="card pad" style={{ maxWidth: 520 }}><h3>Could not load the placement data</h3><p className="muted">{err}</p><button className="btn primary" onClick={() => { setErr(''); load(); }}>Try again</button></div></div>;
  if (!d) return <div className="center"><div className="col" style={{ alignItems: 'center', gap: 12 }}><div className="spinner" />{prog && prog.t > 0 && <span className="small muted">Loading placement data… {Math.min(100, Math.round((prog.n / prog.t) * 100))}%</span>}</div></div>;
  const s = d.settings;
  const openReq = d.requests.filter((r) => r.status === 'Open').length;
  const nav = [
    { grp: 'Work' },
    { to: 'dashboard', l: 'Overview', i: 'home' },
    { to: 'opportunities', l: 'Opportunities', i: 'brief', n: (d.intake || []).length },
    { to: 'schedule', l: 'Schedule', i: 'calendar' },
    { to: 'offers', l: 'Offers', i: 'award' },
    { to: 'companies', l: 'Companies', i: 'building' },
    { to: 'reports', l: 'Reports', i: 'chart' },
    { grp: 'Students' },
    { to: 'students', l: 'All students', i: 'users' },
    { to: 'requests', l: 'Correction requests', i: 'inbox', n: openReq },
    { to: 'notices', l: 'Notices', i: 'bell' },
    { to: 'data-quality', l: 'Data quality', i: 'check' },
    { grp: 'Setup' },
    { to: 'structure', l: 'Batches & programmes', i: 'columns' },
    derived.isAdmin && { to: 'team', l: 'Team & access', i: 'shield' },
    { to: 'settings', l: 'Settings & data', i: 'gear' },
  ].filter(Boolean);

  return <Store.Provider value={{ ...d, ...derived, ...api }}>
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
      <aside className={`side ${navOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brandbar"><BrandMark settings={s} /><div className="grow" title={s.portalName}><b>{s.shortName}</b><span>{(s.portalName || '').replace(new RegExp('^' + (s.shortName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '') || s.unit}</span></div></div>
        <button className="collapse-btn" onClick={toggleSide} title={collapsed ? 'Expand sidebar ( [ )' : 'Collapse sidebar ( [ )'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon n={collapsed ? 'arrowR' : 'arrowL'} size={14} /></button>
        <div className="side-scroll">
          <button className="side-search" onClick={() => setPalette(true)} title="Search (Ctrl+K)"><Icon n="search" size={15} /><span className="lbl">Search</span><span className="kbd right lbl">Ctrl K</span></button>
          <nav className="nav">{nav.map((n, i) => n.grp ? <div className="grp" key={i}>{n.grp}</div> : <NavLink key={n.to} to={`/staff/${n.to}`} title={collapsed ? n.l : undefined}><Icon n={n.i} /><span className="lbl">{n.l}</span>{n.n ? <span className="n">{n.n}</span> : null}</NavLink>)}</nav>
        </div>
        <div className="side-foot">
          <NavLink to="/staff/profile" className={({ isActive }) => `who me-chip${isActive ? ' active' : ''}`} title="My profile: details, theme, password and sign out">
            <span className="avatar">{initials(user.name || user.email)}</span>
            <div className="grow lbl" style={{ minWidth: 0 }}><div className="trunc" style={{ fontWeight: 600 }}>{user.name || user.email}</div><div className="xs muted trunc">{(d.team || []).find((t) => t.email === user.email)?.designation || { admin: 'Placement head', officer: 'Placement team', viewer: 'View only' }[user.role]}</div></div>
            <Icon n="arrowR" size={14} />
          </NavLink>
          <div className="builtby">Built by LSAWS · v{APP_VERSION} · <a href={s.sourceUrl || 'https://github.com/lsaws/lsaws-placement'} target="_blank" rel="noreferrer">Source code</a></div>
        </div>
      </aside>
      <div className="content">
        <header className="appbar">
          <button className="btn icon ghost only-mobile" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon n="menu" /></button>
          <Crumbs />
          <Clock />
          <select className="select scope-sel" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Batch">
            <option value="__current">Batch {s.currentBatch || '—'} (current)</option>
            {derived.batchesAll.filter((b) => b !== s.currentBatch).map((b) => <option key={b} value={b}>Batch {b}</option>)}
            <option value="__all">All batches</option>
          </select>
          <button className="btn icon ghost only-mobile" onClick={() => setPalette(true)} aria-label="Search"><Icon n="search" /></button>
        </header>
        <main className="main" ref={mainRef}><div className="main-inner">
          <Routes>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="students" element={<Students />} />
            <Route path="opportunities" element={<Drives />} />
            <Route path="opportunities/:id" element={<DriveDetail />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="offers" element={<Offers />} />
            <Route path="companies" element={<Companies />} />
            <Route path="reports" element={<Reports />} />
            <Route path="requests" element={<Requests />} />
            <Route path="notices" element={<Notices />} />
            <Route path="data-quality" element={<DataHealth />} />
            <Route path="structure" element={<Structure />} />
            {derived.isAdmin && <Route path="team" element={<Team />} />}
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings onBrand={(st) => setCfg({ ...cfg, settings: { ...cfg.settings, ...st } })} />} />
            <Route path="*" element={<Navigate to="/staff/dashboard" replace />} />
          </Routes>
        </div></main>
      </div>
    </div>
    {pw && <Modal title="Change password" onClose={() => setPw(false)}><ChangePassword onDone={() => setPw(false)} /></Modal>}
    {palette && <Palette onClose={() => setPalette(false)} onStudent={(id) => { setPalette(false); setOpenStudent(id); }} />}
    {openStudent && <StudentDrawer id={openStudent} onClose={() => setOpenStudent(null)} />}
  </Store.Provider>;
}

function Palette({ onClose, onStudent }) {
  const st = useStore(); const nav = useNavigate();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    const pages = [['Overview', 'dashboard'], ['Students', 'students'], ['Opportunities', 'opportunities'], ['Schedule', 'schedule'], ['Offers', 'offers'], ['Companies', 'companies'], ['Reports', 'reports'], ['Correction requests', 'requests'], ['Notices', 'notices'], ['Data quality', 'data-quality'], ['Batches & programmes', 'structure'], ['Settings & data', 'settings']]
      .filter(([l]) => !t || l.toLowerCase().includes(t)).map(([l, p]) => ({ k: 'Page', l, go: () => nav(`/staff/${p}`) }));
    if (!t) return pages.slice(0, 8);
    const studs = st.allStudents.filter((s) => `${fullName(s)} ${s.regNo} ${s.email} ${s.mobile}`.toLowerCase().includes(t)).slice(0, 8).map((s) => ({ k: `Student · ${s.regNo}`, l: fullName(s), go: () => onStudent(s.id) }));
    const drives = st.allDrives.filter((x) => `${x.companyName} ${x.role}`.toLowerCase().includes(t)).slice(0, 6).map((x) => ({ k: `Opportunity · ${x.status}`, l: `${x.companyName} — ${x.role}`, logo: st.companyOf(x), go: () => nav(`/staff/opportunities/${x.id}`) }));
    const cos = st.companies.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 4).map((c) => ({ k: 'Company', l: c.name, logo: c, go: () => nav('/staff/companies?c=' + c.id) }));
    return [...studs, ...drives, ...cos, ...pages];
  }, [q, st, nav, onStudent]);
  useEffect(() => setI(0), [q]);
  const pick = (r) => { r.go(); onClose(); };
  return createPortal(<div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="palette" role="dialog" aria-label="Search">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students, opportunities, companies, pages…" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(res.length - 1, i + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } if (e.key === 'Enter' && res[i]) pick(res[i]); }} />
      <div className="res">{res.length ? res.map((r, k) => <button key={k} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => pick(r)}>{r.logo !== undefined ? <CompanyLogo company={r.logo} name={r.l} size={24} /> : <Icon n={r.k === 'Page' ? 'arrowR' : 'user'} />}<span className="trunc">{r.l}</span><span className="k">{r.k}</span></button>) : <p className="muted small" style={{ padding: 12 }}>Nothing found.</p>}</div>
    </div>
  </div>, document.body);
}

const SECTION = { profile: 'My profile', dashboard: 'Overview', students: 'Students', opportunities: 'Opportunities', schedule: 'Schedule', offers: 'Offers', companies: 'Companies', reports: 'Reports', requests: 'Correction requests', notices: 'Notices', 'data-quality': 'Data quality', structure: 'Batches & programmes', team: 'Team & access', settings: 'Settings & data' };
// Breadcrumb in the top bar, from the URL
function Crumbs() {
  const st = useStore(); const loc = useLocation();
  const [, , sec, id] = loc.pathname.split('/');
  const d = sec === 'opportunities' && id ? st.dById.get(id) : null;
  return <nav className="crumbs grow" aria-label="Breadcrumb">
    {d ? <><NavLink to="/staff/opportunities" end>Opportunities</NavLink><span aria-hidden="true">/</span><b className="trunc">{d.companyName}{d.role ? ` · ${d.role}` : ''}</b></> : <b>{SECTION[sec] || ''}</b>}
  </nav>;
}

export function PageHead({ title, sub, pre, children }) {
  return <div className="ph"><div>{pre && <div className="pre">{pre}</div>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="acts">{children}</div>}</div>;
}
