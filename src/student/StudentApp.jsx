import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import { get, post, patch, api } from '../lib/api.js';
import { useAuth, applyBrand } from '../main.jsx';
import { Icon, Spinner, Chip, Empty, Modal, Field, Seg, Track, StageChip, BrandMark, CompanyLogo, useToast, confirm, Stat, Countdown, Clock } from '../ui.jsx';
import { JDView } from '../components/JobDescription.jsx';
import { ProfileForm, ProfileView } from '../components/ProfileForm.jsx';
import { ChangePassword } from '../auth/Login.jsx';
import { FIELDS, FIELD, fullName } from '../../shared/fields.js';
import { describeEligibility } from '../../shared/eligibility.js';
import { isClosed, reachedOffer, STUDENT_LABEL } from '../../shared/stages.js';
import { fmtDate, fmtShort, fmtDT, lpa, daysLeft, initials } from '../lib/format.js';
import { APP_VERSION } from '../version.js';
import { roleName } from '../../shared/roles.js';
import { resumeChoices } from '../../shared/resumes.js';
import { deadlineAt, fmtDeadline } from '../../shared/time.js';
import { ThemeCard, SecurityCard } from '../components/AccountCards.jsx';

const Ctx = createContext(null);
const useP = () => useContext(Ctx);

export default function StudentApp() {
  const { user, signOut } = useAuth();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname]);
  const mainRef = useRef();
  useEffect(() => { mainRef.current?.scrollTo(0, 0); }, [loc.pathname]);
  const load = useCallback(async () => { try { const r = await get('me/portal'); const m = seenMap(); r.apps.forEach((x) => { if (m[x.id] === undefined) markSeen(x); }); setP(r); applyBrand(r.settings); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <div className="center"><div className="card pad" style={{ maxWidth: 480 }}><h3>Could not open your portal</h3><p className="muted">{err}</p><div className="row"><button className="btn primary" onClick={() => { setErr(''); load(); }}>Try again</button><button className="btn" onClick={signOut}>Sign out</button></div></div></div>;
  if (!p) return <Spinner />;
  const s = p.settings;
  const openCount = p.drives.filter((d) => d.open && d.eligible && !p.apps.some((a) => a.driveId === d.id && a.stage !== 'Withdrawn')).length;
  const updates = p.apps.filter((a) => isUpdated(a)).length;
  const nav = [{ to: 'home', l: 'Home', i: 'home' }, { to: 'opportunities', l: 'Opportunities', i: 'brief', n: openCount }, { to: 'applications', l: 'My applications', i: 'list', n: updates || null }, { to: 'offers', l: 'Offers', i: 'award', n: p.offers.length || null }, { to: 'profile', l: 'My profile', i: 'user' }];
  return <Ctx.Provider value={{ ...p, set: setP, reload: load }}>
    <div className="shell">
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
      <aside className={`side ${navOpen ? 'open' : ''}`}>
        <div className="brandbar"><BrandMark settings={s} /><div className="grow" title={s.portalName}><b>{s.shortName}</b><span>{(s.portalName || '').replace(new RegExp('^' + (s.shortName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '') || s.unit}</span></div></div>
        <div className="side-clock"><Clock compact /></div>
        <div className="side-scroll"><nav className="nav">{nav.map((n) => <NavLink key={n.to} to={`/student/${n.to}`}><Icon n={n.i} /><span className="lbl">{n.l}</span>{n.n ? <span className="n">{n.n}</span> : null}</NavLink>)}</nav>{s.contactEmail && <p className="xs muted" style={{ padding: '0 18px' }}>Questions? <a href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a></p>}</div>
        <div className="side-foot">
          <NavLink to="/student/profile" className={({ isActive }) => `who me-chip${isActive ? ' active' : ''}`} title="My profile: details, resumes, theme, password and sign out">
            <span className="avatar">{initials(fullName(p.profile) || user.email)}</span>
            <div className="grow lbl" style={{ minWidth: 0 }}><div className="trunc" style={{ fontWeight: 600 }}>{fullName(p.profile)}</div><div className="xs muted trunc">{p.profile.regNo}</div></div>
            <Icon n="arrowR" size={14} />
          </NavLink>
          <div className="builtby">Built by LSAWS · v{APP_VERSION} · <a href={s.sourceUrl || 'https://github.com/lsaws/lsaws-placement'} target="_blank" rel="noreferrer">Source code</a></div>
        </div>
      </aside>
      <div className="content">
        <div className="topbar"><button className="btn icon" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon n="menu" /></button><b className="serif grow">{s.shortName}</b><Clock compact /></div>
        <main className="main" ref={mainRef}><div className="main-inner" style={{ maxWidth: 1120 }}>
          <Routes>
            <Route path="home" element={<Home />} />
            <Route path="opportunities" element={<Opportunities />} />
            <Route path="opportunities/:id" element={<Opportunity />} />
            <Route path="applications" element={<Applications />} />
            <Route path="offers" element={<Offers />} />
            <Route path="profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/student/home" replace />} />
          </Routes>
        </div></main>
      </div>
    </div>
    {pw && <Modal title="Change password" onClose={() => setPw(false)}><ChangePassword onDone={() => setPw(false)} /></Modal>}
  </Ctx.Provider>;
}

// "Updated" markers: remember the last round each application was seen at (this browser only).
const SEEN = 'lsp.seen';
const seenMap = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || {}; } catch { return {}; } };
const isUpdated = (a) => { if (a.hidden) return false; const m = seenMap(); return m[a.id] !== undefined && m[a.id] !== a.stage; };
const markSeen = (a) => { try { const m = seenMap(); m[a.id] = a.hidden ? m[a.id] ?? 'Applied' : a.stage; localStorage.setItem(SEEN, JSON.stringify(m)); } catch { /* storage unavailable */ } };
const Head = ({ title, sub, children }) => <div className="ph"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="acts">{children}</div>}</div>;
const appFor = (p, id) => p.apps.find((a) => a.driveId === id);
const stuStage = (d, a) => (a.hidden ? 'Applied' : a.stage);

function Home() {
  const p = useP(); const nav = useNavigate();
  const c = p.completeness;
  const live = p.apps.filter((a) => { const d = p.drives.find((x) => x.id === a.driveId); return d && !isClosed(a.stage) && !reachedOffer(d, a.stage); });
  const openForMe = p.drives.filter((d) => d.open && d.eligible && !appFor(p, d.id)).sort((a, b) => (deadlineAt(a.deadline) || 9e15) - (deadlineAt(b.deadline) || 9e15));
  return <>
    <Head title={`Hello, ${p.profile.firstName || fullName(p.profile)}`} sub={`${p.profile.course || ''}${p.profile.spec1 ? ' · ' + p.profile.spec1 : ''}${p.profile.batch ? ' · Batch ' + p.profile.batch : ''}`} />
    {c.pct < 100 && <div className="card pad mb"><div className="row"><div className="grow"><b>Your profile is {c.pct}% complete</b><div className="small muted">Companies receive your profile when you apply. Missing: {c.missing.slice(0, 5).join(', ')}{c.missing.length > 5 ? '…' : ''}</div></div>{p.editable.length > 0 && <button className="btn primary" onClick={() => nav('/student/profile')}>Complete profile</button>}</div><div className="meter mt8"><i style={{ width: `${c.pct}%` }} /></div></div>}
    {p.profile.placementStatus === 'Placed' && <div className="note ok mb">Congratulations — you have an offer. See <a href="#" onClick={(e) => { e.preventDefault(); nav('/student/offers'); }}>Offers</a>.</div>}
    <div className="stats">
      <Stat icon="brief" tone="info" v={openForMe.length} l="open for you" />
      <Stat icon="send" v={p.apps.filter((a) => a.stage !== 'Withdrawn').length} l="applications" />
      <Stat icon="refresh" tone="purple" v={live.length} l="in process" />
      <Stat icon="award" tone="ok" v={p.offers.length} l="offers" />
    </div>
    <div className="grid2">
      <div className="card pad"><h3>Apply next</h3>{openForMe.length ? openForMe.slice(0, 5).map((d) => { return <div key={d.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role}{d.ctc ? ` · ${lpa(d.ctc)}` : ''}</div></div>{d.deadline && <Countdown deadline={d.deadline} />}</div>; }) : <p className="muted small">Nothing new right now. New opportunities show up here when the placement cell publishes them.</p>}</div>
      <div className="card pad"><h3>Where you stand</h3>{live.length ? live.slice(0, 5).map((a) => { const d = p.drives.find((x) => x.id === a.driveId); return <div key={a.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role}</div></div><StageChip drive={d} stage={stuStage(d, a)} student /></div>; }) : <p className="muted small">Applications in process appear here with their current round.</p>}</div>
    </div>
    {p.notices.length > 0 && <><h2 className="section-t">Notices from the placement cell</h2><div className="card">{p.notices.map((n) => <div key={n.id} className="list-row" style={{ padding: '14px 18px', alignItems: 'flex-start' }}><div className="grow"><div className="row"><b className="serif" style={{ fontSize: 16 }}>{n.title}</b>{n.pinned && <Chip tone="brand">Pinned</Chip>}<span className="xs muted right">{fmtDate(n.date)}</span></div><div className="prose small mt8">{n.body}</div>{n.link && <a className="small" href={n.link} target="_blank" rel="noreferrer">Open link</a>}</div></div>)}</div></>}
  </>;
}

function Opportunities() {
  const p = useP(); const nav = useNavigate();
  const [f, setF] = useState('open');
  const [ord, setOrd] = useState('new');
  const list = useMemo(() => p.drives.filter((d) => {
    const a = appFor(p, d.id);
    if (f === 'open') return d.open && d.eligible && (!a || a.stage === 'Withdrawn');
    if (f === 'applied') return a && a.stage !== 'Withdrawn';
    if (f === 'not') return d.open && !d.eligible;
    return true;
  }).sort((a, b) => ord === 'soon' ? (deadlineAt(a.deadline) || 9e15) - (deadlineAt(b.deadline) || 9e15) : String(b.driveDate || b.deadline || '').localeCompare(String(a.driveDate || a.deadline || ''))), [p, f, ord]);
  const n = (k) => p.drives.filter((d) => { const a = appFor(p, d.id); return k === 'open' ? d.open && d.eligible && (!a || a.stage === 'Withdrawn') : k === 'applied' ? a && a.stage !== 'Withdrawn' : k === 'not' ? d.open && !d.eligible : true; }).length;
  return <>
    <Head title="Opportunities" sub="Companies hiring through the placement cell. You can apply to the ones you are eligible for until the deadline." />
    <div className="toolbar"><Seg value={f} onChange={setF} items={[{ k: 'open', l: 'Open for me', n: n('open') }, { k: 'applied', l: 'Applied', n: n('applied') }, { k: 'not', l: 'Not eligible', n: n('not') }, { k: 'all', l: 'All', n: n('all') }]} /><span className="grow" /><label className="sortmenu"><span className="muted">Sort</span><select value={ord} onChange={(e) => setOrd(e.target.value)} aria-label="Sort by"><option value="new">Newest first</option><option value="soon">Deadline, soonest</option></select></label></div>
    <div className="card">{list.length ? list.map((d) => { const a = appFor(p, d.id); return <div key={d.id} className="opp" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}><CompanyLogo name={d.companyName} logoV={d.logoV} id={d.companyId} size={44} /><div><h4>{d.companyName}</h4><div className="small">{[d.role, d.type].filter(Boolean).join(' · ')}</div>
        <div className="meta">{(d.ctc || d.ctcText) && <span>{d.ctcText || lpa(d.ctc)}</span>}{d.stipend && <span>Stipend {d.stipend}</span>}{d.location && <span>{d.location}</span>}{d.deadline && <span>Apply by {fmtDeadline(d.deadline, { short: true })}</span>}{d.driveDate && <span>Drive {fmtShort(d.driveDate)}</span>}{d.roles?.length > 0 && <span><b>{d.roles.length} roles</b>: {d.roles.map((r) => r.name).join(', ')}</span>}</div>
        {!d.eligible && !a && <div className="xs mt8" style={{ color: 'var(--bad)' }}>{d.reasons[0]}{d.reasons.length > 1 ? ` (+${d.reasons.length - 1} more)` : ''}</div>}
        {d.jd?.skills?.length > 0 && <div className="row wrap mt8" style={{ gap: 4 }}>{d.jd.skills.slice(0, 5).map((x) => <Chip key={x}>{x}</Chip>)}</div>}
      </div></div>
      <div style={{ textAlign: 'right' }}>{a && a.stage !== 'Withdrawn' ? <StageChip drive={d} stage={stuStage(d, a)} student /> : d.open ? (d.eligible ? (d.deadline ? <Countdown deadline={d.deadline} /> : <Chip tone="ok">Open</Chip>) : <Chip tone="bad">Not eligible</Chip>) : <Chip>{d.status === 'Open' ? 'Closed' : d.status}</Chip>}</div>
    </div>; }) : <Empty title={f === 'open' ? 'No open opportunities for you right now' : 'Nothing here'}>{f === 'open' ? 'Check back soon, and keep your profile complete so you are ready to apply.' : ''}</Empty>}</div>
  </>;
}

function Opportunity() {
  const p = useP(); const { id } = useParams(); const nav = useNavigate(); const toast = useToast();
  const d = p.drives.find((x) => x.id === id);
  const a = d && appFor(p, d.id);
  const [applying, setApplying] = useState(false);
  const [changing, setChanging] = useState(false);
  const [cvChange, setCvChange] = useState(false);
  if (!d) return <Empty title="Opportunity not found" action={<button className="btn" onClick={() => nav('/student/opportunities')}>Back</button>} />;
  const applied = a && a.stage !== 'Withdrawn';
  const withdraw = async () => {
    if (!(await confirm({ title: 'Withdraw your application?', body: `Your application to ${d.companyName} is withdrawn. You can apply again while applications are open.`, ok: 'Withdraw', danger: true }))) return;
    try { p.set(await post(`me/withdraw/${d.id}`)); toast('Application withdrawn'); } catch (e) { toast(e.message, { bad: true }); }
  };
  const canWithdraw = applied && p.settings.allowStudentWithdraw && d.allowWithdraw && ['Applied', 'Profile Submitted', d.stages[0], d.stages[1]].includes(a.stage) && !isClosed(a.stage);
  return <>
    <button className="btn ghost sm mb8" onClick={() => nav('/student/opportunities')}><Icon n="arrowL" />Opportunities</button>
    <Head title={d.companyName} sub={[d.role, d.type, d.location].filter(Boolean).join(' · ')}>
      {!applied && d.open && d.eligible && <button className="btn primary" onClick={() => setApplying(true)}><Icon n="send" />Apply now</button>}
      {canWithdraw && <button className="btn" onClick={withdraw}>Withdraw</button>}
    </Head>
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,.7fr)' }}>
      <div className="col" style={{ gap: 16 }}>
        {applied && d.roles?.length > 0 && <div className="card pad"><div className="row"><h3 className="grow" style={{ margin: 0 }}>{(a.roles || []).length > 1 ? 'Your role preferences' : 'Your role'}</h3>{d.open && !isClosed(a.stage) && <button className="btn sm" onClick={() => setChanging(true)}>Change</button>}</div>
          {(a.roles || []).length ? <ol className="small" style={{ margin: '8px 0 0', paddingLeft: a.roles.length > 1 ? 20 : 0, listStyle: a.roles.length > 1 ? undefined : 'none' }}>{a.roles.map((x) => <li key={x}><b>{roleName(d, x) || 'Role removed'}</b>{a.role === x && a.roles.length > 1 ? <span className="muted"> · being considered</span> : null}</li>)}</ol> : <p className="small" style={{ color: 'var(--warn)', margin: '6px 0 0' }}>No role chosen yet.{d.open ? ' Click Change to choose.' : ''}</p>}
        </div>}
        {applied && <div className="card pad"><div className="row"><h3 className="grow" style={{ margin: 0 }}>Resume sent</h3>{d.open && !isClosed(a.stage) && <button className="btn sm" onClick={() => setCvChange(true)}>Change</button>}</div>
          {a.resumeUrl || p.profile.resumeUrl ? <p className="small" style={{ margin: '8px 0 0' }}><a href={a.resumeUrl || p.profile.resumeUrl} target="_blank" rel="noreferrer"><Icon n="file" size={14} /> {a.resumeLabel || 'Main resume'}</a>{d.open ? <span className="muted"> · you can change it until applications close</span> : null}</p> : <p className="small" style={{ color: 'var(--warn)', margin: '6px 0 0' }}>No resume attached.{d.open ? ' Click Change to add one.' : ''}</p>}
        </div>}
        {applied && <div className="card pad"><h3>Your application</h3>{a.hidden ? <p className="small muted" style={{ marginTop: -6 }}>Applied on {fmtDate(a.created)}. Results are awaited — the placement cell will publish them here.</p> : <Track drive={d} app={a} studentView />}</div>}
        {!applied && !d.eligible && <div className="note bad"><b>You are not eligible for this opportunity.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{d.reasons.map((r) => <li key={r}>{r}</li>)}</ul>{d.reasons.some((r) => /profile|resume/i.test(r)) && <div className="mt8">Update your profile to fix the missing details.</div>}</div>}
        {!applied && d.eligible && !d.open && <div className="note warn">Applications are closed for this opportunity.</div>}
        <div className="card pad"><JDView d={d} /></div>
      </div>
      <div className="col" style={{ gap: 16 }}>
        {(d.mode || d.venue) && <div className="card pad"><h3>Drive venue</h3><p className="small" style={{ margin: 0 }}>{d.mode || ''}{d.venue ? ` · ${d.venue}` : ''}</p></div>}
        {Object.keys(d.rounds || {}).some((k) => d.rounds[k]?.date) && <div className="card pad"><h3>Round schedule</h3>{d.stages.filter((k) => d.rounds[k]?.date).map((k) => <div key={k} className="list-row" style={{ padding: '6px 0' }}><span className="grow">{k}</span><span className="small">{d.rounds[k].date}{d.rounds[k].venue ? ` · ${d.rounds[k].venue}` : ''}</span></div>)}</div>}
        {d.roles?.length > 0 && <div className="card pad"><h3>Roles in this drive</h3><p className="small muted" style={{ marginTop: -6 }}>{d.roleMode === 'multi' && d.roles.length > 1 ? `Choose up to ${d.maxRoles || d.roles.length}, in order of preference.` : 'Choose one role when you apply.'}</p>
          {d.roles.map((r) => <div key={r.id} className="list-row" style={{ padding: '8px 0', alignItems: 'flex-start' }}><div className="grow"><b>{r.name}</b>{r.note && <div className="xs muted">{r.note}</div>}</div><div className="small" style={{ textAlign: 'right' }}>{r.ctc ? lpa(r.ctc) : ''}{r.openings ? <div className="xs muted">{r.openings} openings</div> : null}</div></div>)}
        </div>}
        <div className="card pad"><h3>Who can apply</h3><div className="row wrap">{describeEligibility(d.eligibility).map((x) => <Chip key={x}>{x}</Chip>)}</div></div>
      </div>
    </div>
    {applying && <ApplyModal d={d} onClose={() => setApplying(false)} />}
    {changing && <ApplyModal d={d} change onClose={() => setChanging(false)} />}
    {cvChange && <ChangeResume d={d} app={a} onClose={() => setCvChange(false)} />}
  </>;
}

function ApplyModal({ d, onClose, change }) {
  const p = useP(); const toast = useToast(); const nav = useNavigate();
  const mine = p.apps.find((a) => a.driveId === d.id);
  const [roles, setRoles] = useState(() => (mine?.roles || []).filter((x) => d.roles?.some((r) => r.id === x)));
  const needRole = (d.roles || []).length > 0;
  const [cv, setCv] = useState(() => ({ url: p.profile.resumeUrl || '', label: 'Main resume' }));
  const [ans, setAns] = useState(() => Object.fromEntries((p.apps.find((a) => a.driveId === d.id)?.answers ? Object.entries(p.apps.find((a) => a.driveId === d.id).answers) : [])));
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = p.completeness;
  const go = async () => { setBusy(true); try { p.set(await post(`me/apply/${d.id}`, change ? { changeRoles: true, roles } : { answers: ans, roles, resumeUrl: cv.url, resumeLabel: cv.label })); toast(change ? 'Role choice updated' : `Applied to ${d.companyName}`); onClose(); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  if (change) return <Modal title={`Your role at ${d.companyName}`} sub="You can change this until applications close." onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!roles.length || busy} onClick={go}>{busy ? 'Saving…' : 'Save choice'}</button></>}>
    <RolePicker d={d} value={roles} onChange={setRoles} />
  </Modal>;
  return <Modal size="wide" title={`Apply to ${d.companyName}`} sub={d.role} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok || busy || (needRole && !roles.length) || (d.eligibility?.requireResume !== false && !/^https:\/\/\S+$/i.test(cv.url))} onClick={go}>{busy ? 'Submitting…' : 'Submit application'}</button></>}>
    {needRole && <div className="mb"><RolePicker d={d} value={roles} onChange={setRoles} /></div>}
    <div className="mb"><ResumePicker value={cv} onChange={setCv} /></div>
    <div className="note mb">Your profile is sent with this application. Check it is up to date: {fullName(p.profile)}, {p.profile.course} {p.profile.spec1 ? `(${p.profile.spec1}${p.profile.spec2 ? ' / ' + p.profile.spec2 : ''})` : ''}, UG {p.profile.ugPct || '—'}%, current programme {p.profile.pgPct || '—'}%{p.profile.resumeUrl ? <>, <a href={p.profile.resumeUrl} target="_blank" rel="noreferrer">resume</a></> : ', no resume link'}.{' '}{c.pct < 100 && <a href="#" onClick={(e) => { e.preventDefault(); nav('/student/profile'); }}>Edit profile</a>}</div>
    {(d.questions || []).length > 0 && <div className="col" style={{ gap: 14 }}>{d.questions.map((q) => <Field key={q.id} label={q.label} req={q.required}>
      {q.type === 'yesno' ? <select className="select" value={ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })}><option value="">Select…</option><option>Yes</option><option>No</option></select>
        : q.type === 'select' ? <select className="select" value={ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })}><option value="">Select…</option>{String(q.options || '').split(',').map((o) => o.trim()).filter(Boolean).map((o) => <option key={o}>{o}</option>)}</select>
        : q.type === 'textarea' ? <textarea className="textarea" value={ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} />
        : <input className="input" type={q.type === 'url' ? 'url' : 'text'} inputMode={q.type === 'number' ? 'decimal' : undefined} value={ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} />}
    </Field>)}</div>}
    <label className="check mt"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />I confirm my details are correct and I will attend every round if shortlisted.</label>
  </Modal>;
}

function Applications() {
  const p = useP(); const nav = useNavigate();
  const list = [...p.apps].sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const [fresh] = useState(() => new Set(p.apps.filter(isUpdated).map((a) => a.id)));
  useEffect(() => { p.apps.forEach(markSeen); }, [p.apps]);
  return <>
    <Head title="My applications" sub="Each application with the round you are in. Updated by the placement cell as results come in." />
    {list.length ? <div className="col" style={{ gap: 12 }}>{list.map((a) => { const d = p.drives.find((x) => x.id === a.driveId); if (!d) return null; return <div key={a.id} className="card pad">
      <div className="row" style={{ cursor: 'pointer', gap: 12 }} onClick={() => nav(`/student/opportunities/${d.id}`)}><CompanyLogo name={d.companyName} logoV={d.logoV} id={d.companyId} size={40} /><div className="grow"><b className="serif" style={{ fontSize: 17 }}>{d.companyName}</b><div className="small muted">{(a.roles || []).length ? a.roles.map((x) => roleName(d, x)).filter(Boolean).join(' › ') : d.role} · applied {fmtDate(a.created)}</div></div>{fresh.has(a.id) && <Chip tone="brand"><span className="new-dot" style={{ background: 'currentColor' }} />Updated</Chip>}<StageChip drive={d} stage={stuStage(d, a)} student /></div>
      {a.hidden ? <p className="small muted mb8">Results awaited.</p> : <details className="mt8" open={!isClosed(a.stage) && !reachedOffer(d, a.stage)}><summary className="small" style={{ cursor: 'pointer' }}>Progress</summary><Track drive={d} app={a} studentView /></details>}
    </div>; })}</div> : <div className="card"><Empty title="No applications yet" action={<button className="btn primary" onClick={() => nav('/student/opportunities')}>See opportunities</button>}>Apply to an opportunity and follow each round here.</Empty></div>}
  </>;
}

function Offers() {
  const p = useP(); const toast = useToast();
  const respond = async (o, decision) => {
    if (!(await confirm({ title: decision === 'accept' ? `Accept the ${o.company} offer?` : `Decline the ${o.company} offer?`, body: decision === 'accept' ? 'The placement cell is informed. Talk to them before accepting if you hold other offers.' : 'This cannot be undone from the portal.', ok: decision === 'accept' ? 'Accept offer' : 'Decline offer', danger: decision !== 'accept' }))) return;
    try { p.set(await post(`me/offers/${o.id}`, { decision })); toast('Response recorded'); } catch (e) { toast(e.message, { bad: true }); }
  };
  return <>
    <Head title="Offers" />
    {p.offers.length ? <div className="col" style={{ gap: 12 }}>{p.offers.map((o) => <div key={o.id} className="card pad"><div className="row wrap"><div className="grow"><b className="serif" style={{ fontSize: 18 }}>{o.company}</b><div className="small muted">{o.role} · {o.type}{o.location ? ` · ${o.location}` : ''}</div></div><div className="serif" style={{ fontSize: 22, fontWeight: 600 }}>{lpa(o.ctc)}</div><Chip tone={['Declined', 'Revoked'].includes(o.status) ? 'bad' : 'ok'}>{o.status}</Chip></div>
      <dl className="kv mt8"><dt>Offer date</dt><dd>{fmtDate(o.offerDate)}</dd><dt>Joining date</dt><dd>{fmtDate(o.joiningDate)}</dd>{o.letter && <><dt>Offer letter</dt><dd><a href={o.letter} target="_blank" rel="noreferrer">Open</a></dd></>}</dl>
      {p.settings.studentOfferResponse && o.status === 'Offered' && <div className="row mt"><button className="btn primary" onClick={() => respond(o, 'accept')}>Accept offer</button><button className="btn" onClick={() => respond(o, 'decline')}>Decline</button></div>}
    </div>)}</div> : <div className="card"><Empty title="No offers yet">When you are selected, your offer appears here.</Empty></div>}
  </>;
}

function Profile() {
  const p = useP(); const toast = useToast();
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [req, setReq] = useState(null);
  const canEdit = p.editable.length > 0;
  const save = async () => {
    setBusy(true);
    const body = Object.fromEntries(p.editable.map((k) => [k, edit[k] ?? '']));
    try { p.set(await patch('me/profile', body)); toast('Profile saved'); setEdit(null); window.scrollTo(0, 0); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  const sendReq = async () => { try { p.set(await post('me/requests', req)); toast('Request sent to the placement cell'); setReq(null); } catch (e) { toast(e.message, { bad: true }); } };
  const openReqs = p.requests.filter((r) => r.status === 'Open');
  return <>
    <Head title="My profile" sub="This is what companies receive when you apply.">
      {!edit && canEdit && <button className="btn primary" onClick={() => setEdit({ ...p.profile })}><Icon n="edit" />Edit profile</button>}
      {!edit && <button className="btn" onClick={() => setReq({ message: '', fields: [] })}>Request a correction</button>}
    </Head>
    {p.locked ? <div className="note mb"><Icon n="lock" size={14} /> Your profile is locked by the placement cell. To change something, use “Request a correction”.</div>
      : !p.editWindowOpen ? <div className="note mb">Profile editing is closed right now. Use “Request a correction” if something is wrong.</div>
        : <div className="note ok mb">You can edit your profile. Fields with a lock are managed by the placement cell.</div>}
    {openReqs.length > 0 && <div className="note warn mb">{openReqs.length} correction {openReqs.length === 1 ? 'request is' : 'requests are'} waiting for the placement cell.</div>}
    {p.requests.filter((r) => r.status !== 'Open' && r.reply).slice(0, 3).map((r) => <div key={r.id} className="note mb">Placement cell replied ({fmtDT(r.resolvedAt)}): {r.reply}</div>)}
    {!edit && <ResumeLibrary />}
    {edit ? <>
      <ProfileForm value={edit} onChange={setEdit} editable={p.editable} structure={p.settings.structure} />
      <div className="row mt" style={{ position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '12px 0', borderTop: '1px solid var(--rule)' }}><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
    </> : <ProfileView value={p.profile} />}
    {req && <Modal title="Request a correction" sub="Tell the placement cell what is wrong. They will fix it or unlock your profile." onClose={() => setReq(null)} footer={<><button className="btn" onClick={() => setReq(null)}>Cancel</button><button className="btn primary" disabled={!req.message.trim()} onClick={sendReq}>Send request</button></>}>
      <Field label="Which details? (optional)"><select className="select" multiple style={{ height: 140 }} value={req.fields} onChange={(e) => setReq({ ...req, fields: [...e.target.selectedOptions].map((o) => o.value) })}>{FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></Field>
      <Field label="What should change?" req style={{ marginTop: 12 }}><textarea className="textarea" value={req.message} onChange={(e) => setReq({ ...req, message: e.target.value })} placeholder="e.g. My UG percentage is 78.4, not 74.8. Marks card attached on the drive link." /></Field>
    </Modal>}
    {!edit && <div className="grid2 mt" style={{ alignItems: 'start' }}><SecurityCard /><ThemeCard /></div>}
  </>;
}

// Choose one role, or several in order of preference.
function RolePicker({ d, value, onChange }) {
  const multi = d.roleMode === 'multi' && d.roles.length > 1;
  const max = multi ? (+d.maxRoles || d.roles.length) : 1;
  const toggle = (id) => {
    if (!multi) return onChange([id]);
    if (value.includes(id)) return onChange(value.filter((x) => x !== id));
    if (value.length >= max) return;
    onChange([...value, id]);
  };
  const move = (i, dir) => { const l = [...value]; const j = i + dir; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; onChange(l); };
  return <div>
    <div style={{ fontWeight: 600, marginBottom: 4 }}>{multi ? `Choose the roles you want (up to ${max}), then put them in order of preference` : 'Choose the role you are applying for'}<span className="req" style={{ color: 'var(--bad)' }}> *</span></div>
    <div className="role-pick">{d.roles.map((r) => { const i = value.indexOf(r.id); const on = i >= 0; return <label key={r.id} className={`role-opt ${on ? 'on' : ''}`}>
      <input type={multi ? 'checkbox' : 'radio'} name={`role-${d.id}`} checked={on} disabled={multi && !on && value.length >= max} onChange={() => toggle(r.id)} />
      <span className="grow"><b>{r.name}</b>{r.note && <span className="xs muted" style={{ display: 'block' }}>{r.note}</span>}</span>
      <span className="small" style={{ textAlign: 'right' }}>{r.ctc ? lpa(r.ctc) : ''}{r.openings ? <span className="xs muted" style={{ display: 'block' }}>{r.openings} openings</span> : null}</span>
      {multi && on && <span className="rank">{i + 1}</span>}
    </label>; })}</div>
    {multi && value.length > 1 && <div className="mt8"><div className="small muted mb8">Your order of preference</div>{value.map((x, i) => <div key={x} className="row" style={{ padding: '4px 0' }}><span className="rank">{i + 1}</span><span className="grow">{roleName(d, x)}</span><button type="button" className="btn icon sm ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon n="up" size={14} /></button><button type="button" className="btn icon sm ghost" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)}><Icon n="down" size={14} /></button></div>)}</div>}
  </div>;
}

// Which resume goes with an application: the main one, a saved version, or a link just for this one.
function ResumePicker({ value, onChange }) {
  const p = useP();
  const list = resumeChoices(p.profile);
  const known = list.find((r) => r.url === value.url);
  const [other, setOther] = useState(!known && !!value.url);
  return <div>
    <div style={{ fontWeight: 600, marginBottom: 4 }}>Resume for this application</div>
    <div className="role-pick">
      {list.map((r) => <label key={r.id} className={`role-opt ${!other && value.url === r.url ? 'on' : ''}`}>
        <input type="radio" name="cv" checked={!other && value.url === r.url} onChange={() => { setOther(false); onChange({ url: r.url, label: r.label }); }} />
        <span className="grow"><b>{r.label}</b><span className="xs muted trunc" style={{ display: 'block', maxWidth: 520 }}>{r.url}</span></span>
        <a className="small" href={r.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Open</a>
      </label>)}
      <label className={`role-opt ${other ? 'on' : ''}`}>
        <input type="radio" name="cv" checked={other} onChange={() => { setOther(true); onChange({ url: '', label: 'Uploaded for this application' }); }} />
        <span className="grow"><b>A different resume, just for this application</b>
          {other && <input className="input mt8" autoFocus placeholder="Paste a Google Drive link (set to “Anyone with the link”)" value={value.url} onChange={(e) => onChange({ url: e.target.value.trim(), label: 'Uploaded for this application' })} />}
        </span>
      </label>
    </div>
    {!list.length && !other && <p className="xs" style={{ color: 'var(--warn)', margin: '6px 0 0' }}>You have no resume on your profile yet. Choose “A different resume” and paste a link.</p>}
    {other && value.url && !/^https:\/\/\S+$/i.test(value.url) && <p className="xs" style={{ color: 'var(--bad)', margin: '6px 0 0' }}>Paste the full link, starting with https://</p>}
  </div>;
}

function ChangeResume({ d, app, onClose }) {
  const p = useP(); const toast = useToast();
  const [cv, setCv] = useState({ url: app.resumeUrl || p.profile.resumeUrl || '', label: app.resumeLabel || 'Main resume' });
  const [busy, setBusy] = useState(false);
  const ok = /^https:\/\/\S+$/i.test(cv.url);
  const go = async () => { setBusy(true); try { p.set(await post(`me/apply/${d.id}`, { changeResume: true, resumeUrl: cv.url, resumeLabel: cv.label })); toast('Resume updated for this application'); onClose(); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  return <Modal title={`Resume for ${d.companyName}`} sub="The placement cell and the company see the resume you pick here for this application." onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok || busy} onClick={go}>{busy ? 'Saving…' : 'Use this resume'}</button></>}>
    <ResumePicker value={cv} onChange={setCv} />
  </Modal>;
}

// Several resume versions kept on the profile (e.g. one for Finance roles, one for Marketing).
function ResumeLibrary() {
  const p = useP(); const toast = useToast();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const saved = p.profile.resumes || [];
  const save = async (resumes, main) => { setBusy(true); try { p.set(await api('me/resumes', { method: 'PUT', body: { resumes, ...(main ? { main } : {}) } })); toast(main ? 'Main resume changed' : 'Resumes saved'); setList(null); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  const l = list || saved;
  return <div className="card pad mb">
    <div className="row"><h3 className="grow" style={{ margin: 0 }}>My resumes</h3>{!list && <button className="btn sm" onClick={() => setList(saved.length ? saved.map((r) => ({ ...r })) : [{ label: '', url: '' }])}><Icon n="edit" />{saved.length ? 'Edit' : 'Add versions'}</button>}</div>
    <p className="small muted" style={{ margin: '4px 0 12px' }}>Keep up to 6 versions (for example one for Finance roles and one for Marketing). When you apply, you choose which one to send. Use Google Drive links set to “Anyone with the link”.</p>
    {p.profile.resumeUrl && <div className="list-row" style={{ padding: '8px 0' }}><Icon n="file" /><b className="grow">Main resume <span className="xs muted" style={{ fontWeight: 400 }}>(on your profile)</span></b><a className="small" href={p.profile.resumeUrl} target="_blank" rel="noreferrer">Open</a></div>}
    {!list ? saved.map((r) => <div key={r.id} className="list-row" style={{ padding: '8px 0' }}><Icon n="file" /><span className="grow"><b>{r.label}</b></span><a className="small" href={r.url} target="_blank" rel="noreferrer">Open</a>{r.url !== p.profile.resumeUrl && <button className="btn sm ghost" disabled={busy} onClick={() => save(saved, r.url)}>Make main</button>}</div>)
      : <div className="col" style={{ gap: 8 }}>
        {l.map((r, i) => <div key={i} className="row wrap" style={{ gap: 8 }}>
          <input className="input" style={{ flex: '0 1 200px' }} placeholder="Name, e.g. Finance resume" value={r.label} onChange={(e) => { const x = [...l]; x[i] = { ...r, label: e.target.value }; setList(x); }} aria-label="Resume name" />
          <input className="input" style={{ flex: '1 1 320px' }} placeholder="https://drive.google.com/…" value={r.url} onChange={(e) => { const x = [...l]; x[i] = { ...r, url: e.target.value.trim() }; setList(x); }} aria-label="Resume link" />
          <button className="btn ghost danger sm" onClick={() => setList(l.filter((_, k) => k !== i))}>Remove</button>
        </div>)}
        <div className="row wrap">{l.length < 6 && <button className="btn sm" onClick={() => setList([...l, { label: '', url: '' }])}><Icon n="plus" />Add another</button>}<span className="grow" /><button className="btn sm" onClick={() => setList(null)}>Cancel</button><button className="btn sm primary" disabled={busy || l.some((r) => r.url && !/^https:\/\/\S+$/i.test(r.url))} onClick={() => save(l.filter((r) => r.url))}>Save resumes</button></div>
      </div>}
    {!p.profile.resumeUrl && !saved.length && !list && <p className="small" style={{ color: 'var(--warn)', margin: 0 }}>No resume yet. Add your main resume in your profile, or add a version here.</p>}
  </div>;
}
