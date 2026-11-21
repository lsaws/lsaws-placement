import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import { get, post, patch } from '../lib/api.js';
import { useAuth, applyBrand } from '../main.jsx';
import { Icon, Spinner, Chip, Empty, Modal, Field, Seg, Track, StageChip, BrandMark, CompanyLogo, useToast, confirm } from '../ui.jsx';
import { JDView } from '../components/JobDescription.jsx';
import { ProfileForm, ProfileView } from '../components/ProfileForm.jsx';
import { ChangePassword } from '../auth/Login.jsx';
import { FIELDS, FIELD, fullName } from '../../shared/fields.js';
import { describeEligibility } from '../../shared/eligibility.js';
import { isClosed, reachedOffer, STUDENT_LABEL } from '../../shared/stages.js';
import { fmtDate, fmtShort, fmtDT, lpa, daysLeft, initials } from '../lib/format.js';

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
        <div className="brandbar"><BrandMark settings={s} /><div className="grow"><b>{s.shortName}</b><span>{s.unit}</span></div></div>
        <div className="side-scroll"><nav className="nav">{nav.map((n) => <NavLink key={n.to} to={`/student/${n.to}`}><Icon n={n.i} /><span className="lbl">{n.l}</span>{n.n ? <span className="n">{n.n}</span> : null}</NavLink>)}</nav>{s.contactEmail && <p className="xs muted" style={{ padding: '0 18px' }}>Questions? <a href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a></p>}</div>
        <div className="side-foot">
          <div className="who"><span className="avatar">{initials(fullName(p.profile) || user.email)}</span><div className="grow"><div className="trunc" style={{ fontWeight: 600 }}>{fullName(p.profile)}</div><div className="xs muted trunc">{p.profile.regNo}</div></div></div>
          <div className="row mt8"><button className="btn sm" onClick={() => setPw(true)}><Icon n="key" />Password</button><button className="btn sm ghost" onClick={signOut}><Icon n="out" />Sign out</button></div>
          <div className="builtby">Built by LSAWS · <a href={s.sourceUrl || 'https://github.com/lsaws/lsaws-placement'} target="_blank" rel="noreferrer">Source code</a></div>
        </div>
      </aside>
      <div className="content">
        <div className="topbar"><button className="btn icon" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon n="menu" /></button><b className="serif">{s.shortName} {s.unit}</b></div>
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
  const openForMe = p.drives.filter((d) => d.open && d.eligible && !appFor(p, d.id)).sort((a, b) => String(a.deadline || '9').localeCompare(String(b.deadline || '9')));
  return <>
    <Head title={`Hello, ${p.profile.firstName || fullName(p.profile)}`} sub={`${p.profile.course || ''}${p.profile.spec1 ? ' · ' + p.profile.spec1 : ''}${p.profile.batch ? ' · Batch ' + p.profile.batch : ''}`} />
    {c.pct < 100 && <div className="card pad mb"><div className="row"><div className="grow"><b>Your profile is {c.pct}% complete</b><div className="small muted">Companies receive your profile when you apply. Missing: {c.missing.slice(0, 5).join(', ')}{c.missing.length > 5 ? '…' : ''}</div></div>{p.editable.length > 0 && <button className="btn primary" onClick={() => nav('/student/profile')}>Complete profile</button>}</div><div className="meter mt8"><i style={{ width: `${c.pct}%` }} /></div></div>}
    {p.profile.placementStatus === 'Placed' && <div className="note ok mb">Congratulations — you have an offer. See <a href="#" onClick={(e) => { e.preventDefault(); nav('/student/offers'); }}>Offers</a>.</div>}
    <div className="stats">
      <div className="stat"><div className="v">{openForMe.length}</div><div className="l">open for you</div></div>
      <div className="stat"><div className="v">{p.apps.filter((a) => a.stage !== 'Withdrawn').length}</div><div className="l">applications</div></div>
      <div className="stat"><div className="v">{live.length}</div><div className="l">in process</div></div>
      <div className="stat"><div className="v">{p.offers.length}</div><div className="l">offers</div></div>
    </div>
    <div className="grid2">
      <div className="card pad"><h3>Apply next</h3>{openForMe.length ? openForMe.slice(0, 5).map((d) => { const n = daysLeft(d.deadline); return <div key={d.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role}{d.ctc ? ` · ${lpa(d.ctc)}` : ''}</div></div>{d.deadline && <Chip tone={n <= 1 ? 'bad' : n <= 3 ? 'warn' : ''}>{n === 0 ? 'Closes today' : `${n} days left`}</Chip>}</div>; }) : <p className="muted small">Nothing new right now. New opportunities show up here when the placement cell publishes them.</p>}</div>
      <div className="card pad"><h3>Where you stand</h3>{live.length ? live.slice(0, 5).map((a) => { const d = p.drives.find((x) => x.id === a.driveId); return <div key={a.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role}</div></div><StageChip drive={d} stage={stuStage(d, a)} student /></div>; }) : <p className="muted small">Applications in process appear here with their current round.</p>}</div>
    </div>
    {p.notices.length > 0 && <><h2 className="section-t">Notices from the placement cell</h2><div className="card">{p.notices.map((n) => <div key={n.id} className="list-row" style={{ padding: '14px 18px', alignItems: 'flex-start' }}><div className="grow"><div className="row"><b className="serif" style={{ fontSize: 16 }}>{n.title}</b>{n.pinned && <Chip tone="brand">Pinned</Chip>}<span className="xs muted right">{fmtDate(n.date)}</span></div><div className="prose small mt8">{n.body}</div>{n.link && <a className="small" href={n.link} target="_blank" rel="noreferrer">Open link</a>}</div></div>)}</div></>}
  </>;
}

function Opportunities() {
  const p = useP(); const nav = useNavigate();
  const [f, setF] = useState('open');
  const list = useMemo(() => p.drives.filter((d) => {
    const a = appFor(p, d.id);
    if (f === 'open') return d.open && d.eligible && (!a || a.stage === 'Withdrawn');
    if (f === 'applied') return a && a.stage !== 'Withdrawn';
    if (f === 'not') return d.open && !d.eligible;
    return true;
  }).sort((a, b) => String(b.deadline || b.driveDate || '').localeCompare(String(a.deadline || a.driveDate || ''))), [p, f]);
  const n = (k) => p.drives.filter((d) => { const a = appFor(p, d.id); return k === 'open' ? d.open && d.eligible && (!a || a.stage === 'Withdrawn') : k === 'applied' ? a && a.stage !== 'Withdrawn' : k === 'not' ? d.open && !d.eligible : true; }).length;
  return <>
    <Head title="Opportunities" sub="Companies hiring through the placement cell. You can apply to the ones you are eligible for until the deadline." />
    <div className="toolbar"><Seg value={f} onChange={setF} items={[{ k: 'open', l: 'Open for me', n: n('open') }, { k: 'applied', l: 'Applied', n: n('applied') }, { k: 'not', l: 'Not eligible', n: n('not') }, { k: 'all', l: 'All', n: n('all') }]} /></div>
    <div className="card">{list.length ? list.map((d) => { const a = appFor(p, d.id); const left = daysLeft(d.deadline); return <div key={d.id} className="opp" style={{ cursor: 'pointer' }} onClick={() => nav(`/student/opportunities/${d.id}`)}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}><CompanyLogo name={d.companyName} logoV={d.logoV} id={d.companyId} size={44} /><div><h4>{d.companyName}</h4><div className="small">{d.role} · {d.type}</div>
        <div className="meta">{(d.ctc || d.ctcText) && <span>{d.ctcText || lpa(d.ctc)}</span>}{d.stipend && <span>Stipend {d.stipend}</span>}{d.location && <span>{d.location}</span>}{d.deadline && <span>Apply by {fmtShort(d.deadline)}</span>}{d.driveDate && <span>Drive {fmtShort(d.driveDate)}</span>}</div>
        {!d.eligible && !a && <div className="xs mt8" style={{ color: 'var(--bad)' }}>{d.reasons[0]}{d.reasons.length > 1 ? ` (+${d.reasons.length - 1} more)` : ''}</div>}
        {d.jd?.skills?.length > 0 && <div className="row wrap mt8" style={{ gap: 4 }}>{d.jd.skills.slice(0, 5).map((x) => <Chip key={x}>{x}</Chip>)}</div>}
      </div></div>
      <div style={{ textAlign: 'right' }}>{a && a.stage !== 'Withdrawn' ? <StageChip drive={d} stage={stuStage(d, a)} student /> : d.open ? (d.eligible ? <Chip tone={left != null && left <= 2 ? 'warn' : 'ok'}>{left === 0 ? 'Closes today' : left != null ? `${left} days left` : 'Open'}</Chip> : <Chip tone="bad">Not eligible</Chip>) : <Chip>{d.status}</Chip>}</div>
    </div>; }) : <Empty title={f === 'open' ? 'No open opportunities for you right now' : 'Nothing here'}>{f === 'open' ? 'Check back soon, and keep your profile complete so you are ready to apply.' : ''}</Empty>}</div>
  </>;
}

function Opportunity() {
  const p = useP(); const { id } = useParams(); const nav = useNavigate(); const toast = useToast();
  const d = p.drives.find((x) => x.id === id);
  const a = d && appFor(p, d.id);
  const [applying, setApplying] = useState(false);
  if (!d) return <Empty title="Opportunity not found" action={<button className="btn" onClick={() => nav('/student/opportunities')}>Back</button>} />;
  const applied = a && a.stage !== 'Withdrawn';
  const withdraw = async () => {
    if (!(await confirm({ title: 'Withdraw your application?', body: `Your application to ${d.companyName} is withdrawn. You can apply again while applications are open.`, ok: 'Withdraw', danger: true }))) return;
    try { p.set(await post(`me/withdraw/${d.id}`)); toast('Application withdrawn'); } catch (e) { toast(e.message, { bad: true }); }
  };
  const canWithdraw = applied && p.settings.allowStudentWithdraw && d.allowWithdraw && ['Applied', 'Profile Submitted', d.stages[0], d.stages[1]].includes(a.stage) && !isClosed(a.stage);
  return <>
    <button className="btn ghost sm mb8" onClick={() => nav('/student/opportunities')}><Icon n="arrowL" />Opportunities</button>
    <Head title={d.companyName} sub={`${d.role} · ${d.type}${d.location ? ' · ' + d.location : ''}`}>
      {!applied && d.open && d.eligible && <button className="btn primary" onClick={() => setApplying(true)}><Icon n="send" />Apply now</button>}
      {canWithdraw && <button className="btn" onClick={withdraw}>Withdraw</button>}
    </Head>
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,.7fr)' }}>
      <div className="col" style={{ gap: 16 }}>
        {applied && <div className="card pad"><h3>Your application</h3>{a.hidden ? <p className="small muted" style={{ marginTop: -6 }}>Applied on {fmtDate(a.created)}. Results are awaited — the placement cell will publish them here.</p> : <Track drive={d} app={a} studentView />}</div>}
        {!applied && !d.eligible && <div className="note bad"><b>You are not eligible for this opportunity.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{d.reasons.map((r) => <li key={r}>{r}</li>)}</ul>{d.reasons.some((r) => /profile|resume/i.test(r)) && <div className="mt8">Update your profile to fix the missing details.</div>}</div>}
        {!applied && d.eligible && !d.open && <div className="note warn">Applications are closed for this opportunity.</div>}
        <div className="card pad"><JDView d={d} /></div>
      </div>
      <div className="col" style={{ gap: 16 }}>
        {(d.mode || d.venue) && <div className="card pad"><h3>Drive venue</h3><p className="small" style={{ margin: 0 }}>{d.mode || ''}{d.venue ? ` · ${d.venue}` : ''}</p></div>}
        {Object.keys(d.rounds || {}).some((k) => d.rounds[k]?.date) && <div className="card pad"><h3>Round schedule</h3>{d.stages.filter((k) => d.rounds[k]?.date).map((k) => <div key={k} className="list-row" style={{ padding: '6px 0' }}><span className="grow">{k}</span><span className="small">{d.rounds[k].date}{d.rounds[k].venue ? ` · ${d.rounds[k].venue}` : ''}</span></div>)}</div>}
        <div className="card pad"><h3>Who can apply</h3><div className="row wrap">{describeEligibility(d.eligibility).map((x) => <Chip key={x}>{x}</Chip>)}</div></div>
      </div>
    </div>
    {applying && <ApplyModal d={d} onClose={() => setApplying(false)} />}
  </>;
}

function ApplyModal({ d, onClose }) {
  const p = useP(); const toast = useToast(); const nav = useNavigate();
  const [ans, setAns] = useState(() => Object.fromEntries((p.apps.find((a) => a.driveId === d.id)?.answers ? Object.entries(p.apps.find((a) => a.driveId === d.id).answers) : [])));
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = p.completeness;
  const go = async () => { setBusy(true); try { p.set(await post(`me/apply/${d.id}`, { answers: ans })); toast(`Applied to ${d.companyName}`); onClose(); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); } };
  return <Modal size="wide" title={`Apply to ${d.companyName}`} sub={d.role} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok || busy} onClick={go}>{busy ? 'Submitting…' : 'Submit application'}</button></>}>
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
      <div className="row" style={{ cursor: 'pointer', gap: 12 }} onClick={() => nav(`/student/opportunities/${d.id}`)}><CompanyLogo name={d.companyName} logoV={d.logoV} id={d.companyId} size={40} /><div className="grow"><b className="serif" style={{ fontSize: 17 }}>{d.companyName}</b><div className="small muted">{d.role} · applied {fmtDate(a.created)}</div></div>{fresh.has(a.id) && <Chip tone="brand"><span className="new-dot" style={{ background: 'currentColor' }} />Updated</Chip>}<StageChip drive={d} stage={stuStage(d, a)} student /></div>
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
    {edit ? <>
      <ProfileForm value={edit} onChange={setEdit} editable={p.editable} structure={p.settings.structure} />
      <div className="row mt" style={{ position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '12px 0', borderTop: '1px solid var(--rule)' }}><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
    </> : <ProfileView value={p.profile} />}
    {req && <Modal title="Request a correction" sub="Tell the placement cell what is wrong. They will fix it or unlock your profile." onClose={() => setReq(null)} footer={<><button className="btn" onClick={() => setReq(null)}>Cancel</button><button className="btn primary" disabled={!req.message.trim()} onClick={sendReq}>Send request</button></>}>
      <Field label="Which details? (optional)"><select className="select" multiple style={{ height: 140 }} value={req.fields} onChange={(e) => setReq({ ...req, fields: [...e.target.selectedOptions].map((o) => o.value) })}>{FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></Field>
      <Field label="What should change?" req style={{ marginTop: 12 }}><textarea className="textarea" value={req.message} onChange={(e) => setReq({ ...req, message: e.target.value })} placeholder="e.g. My UG percentage is 78.4, not 74.8. Marks card attached on the drive link." /></Field>
    </Modal>}
  </>;
}
