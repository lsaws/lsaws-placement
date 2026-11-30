import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, PageHead } from './StaffApp.jsx';
import { Chip, Empty, Icon, Stat, Countdown } from '../ui.jsx';
import { ACTIVE_OFFER, stageList, isClosed, reachedOffer } from '../../shared/stages.js';
import { fullName } from '../../shared/fields.js';
import { fmtShort, lpa, daysLeft, todayISO, ratio } from '../lib/format.js';
import { DS_TONE } from './Drives.jsx';
import { isPast, deadlineAt, fmtDeadline } from '../../shared/time.js';

export function Bars({ rows, fmt = (v) => v, max }) {
  const m = max || Math.max(1, ...rows.map((r) => r.v));
  return <div className="bars">{rows.map((r) => <div className="b" key={r.l} title={`${r.l}: ${fmt(r.v)}${r.sub ? ` (${r.sub})` : ''}`}><span>{r.l}</span><span className="t"><i style={{ width: `${(r.v / m) * 100}%` }} /></span><b className="tnum" style={{ textAlign: 'right' }}>{fmt(r.v)}</b></div>)}</div>;
}

export function placementStats(st, students = st.students) {
  const ids = new Set(students.map((s) => s.id));
  const offers = st.offers.filter((o) => ids.has(o.studentId) && ACTIVE_OFFER.includes(o.status));
  const placed = new Set(offers.map((o) => o.studentId));
  const optedOut = students.filter((s) => ['Opted out', 'Higher studies'].includes(s.placementStatus)).length;
  const ctcs = offers.map((o) => +o.ctc).filter((x) => x > 0);
  const best = new Map(); offers.forEach((o) => { const v = +o.ctc || 0; if (v > (best.get(o.studentId) || 0)) best.set(o.studentId, v); });
  const bests = [...best.values()].filter((x) => x > 0).sort((a, b) => a - b);
  return {
    total: students.length, placed: placed.size, optedOut, interested: students.length - optedOut,
    rate: ratio(placed.size, students.length - optedOut), offers: offers.length,
    highest: ctcs.length ? Math.max(...ctcs) : 0,
    avg: bests.length ? Math.round((bests.reduce((a, b) => a + b, 0) / bests.length) * 100) / 100 : 0,
    median: bests.length ? bests[Math.floor(bests.length / 2)] : 0,
  };
}

export default function Dashboard() {
  const st = useStore();
  const nav = useNavigate();
  const p = useMemo(() => placementStats(st), [st]);
  const today = todayISO();
  const open = st.drives.filter((d) => d.status === 'Open');
  const upcoming = st.drives.filter((d) => d.driveDate && d.driveDate >= today && !['Cancelled', 'Completed'].includes(d.status)).sort((a, b) => a.driveDate.localeCompare(b.driveDate)).slice(0, 6);
  const closing = open.filter((d) => d.deadline && !isPast(d.deadline)).sort((a, b) => deadlineAt(a.deadline) - deadlineAt(b.deadline)).slice(0, 6);
  const applied = new Set(st.apps.map((a) => a.studentId));
  const neverApplied = st.students.filter((s) => !applied.has(s.id) && s.placementStatus === 'Unplaced').length;
  const funnel = useMemo(() => {
    let ap = 0, sh = 0, iv = 0, sel = 0;
    for (const a of st.apps) {
      if (a.stage === 'Withdrawn') continue;
      const d = st.dById.get(a.driveId); if (!d) continue;
      const l = stageList(d); ap++;
      const reached = Math.max(l.indexOf(a.stage), ...(a.history || []).map((h) => l.indexOf(h.stage)));
      const sIdx = l.indexOf('Shortlisted') >= 0 ? l.indexOf('Shortlisted') : 2;
      if (reached >= sIdx) sh++;
      if (reached > sIdx) iv++;
      if (reachedOffer(d, a.stage)) sel++;
    }
    return [{ l: 'Applications', v: ap }, { l: 'Shortlisted', v: sh }, { l: 'Went to later rounds', v: iv }, { l: 'Selected', v: sel }];
  }, [st.apps, st.dById]);
  const bySpec = useMemo(() => {
    const m = {};
    st.students.forEach((s) => { const k = s.spec1 || 'Not set'; m[k] = m[k] || { t: 0, p: 0 }; m[k].t++; if (s.placementStatus === 'Placed') m[k].p++; });
    return Object.entries(m).map(([l, x]) => ({ l, v: ratio(x.p, x.t), sub: `${x.p} of ${x.t}` })).sort((a, b) => b.v - a.v);
  }, [st.students]);
  const recentOffers = [...st.offers].filter((o) => ACTIVE_OFFER.includes(o.status)).sort((a, b) => String(b.offerDate || b.created).localeCompare(String(a.offerDate || a.created))).slice(0, 6);
  const openReq = st.requests.filter((r) => r.status === 'Open').length;
  const incomplete = st.students.filter((s) => !s.resumeUrl).length;
  const recent = useMemo(() => {
    const since = new Date(Date.now() - 24 * 3600e3).toISOString();
    const m = new Map(); let n = 0; const src = {};
    for (const a of st.apps) {
      if (String(a.created || '') < since) continue;
      n++; src[a.source || 'team'] = (src[a.source || 'team'] || 0) + 1;
      m.set(a.driveId, (m.get(a.driveId) || 0) + 1);
    }
    return { n, src, by: [...m.entries()].map(([id, c]) => ({ d: st.dById.get(id), c })).filter((x) => x.d).sort((x, y) => y.c - x.c).slice(0, 6) };
  }, [st.apps, st.dById]);
  const inbox = useMemo(() => { const m = new Map(); (st.intake || []).forEach((x) => m.set(x.driveId, (m.get(x.driveId) || 0) + 1)); return [...m.entries()]; }, [st.intake]);
  const inboxN = (st.intake || []).length;

  if (!st.students.length) return <>
    <PageHead title={`${st.settings.shortName} placement overview`} />
    <div className="card"><Empty title="Start by loading your students" action={st.canWrite && <button className="btn primary" onClick={() => nav('/staff/students')}><Icon n="up" />Go to Students → Import</button>}>Import the master data workbook. Then add opportunities, or import past drives from Settings → Data.</Empty></div>
  </>;

  return <>
    <PageHead title={`${st.settings.shortName} placement overview`} sub={`Batch ${st.settings.currentBatch || '—'} · as of ${fmtShort(today)}`}>
      {st.canWrite && <button className="btn primary" onClick={() => nav('/staff/opportunities')}><Icon n="plus" />New opportunity</button>}
    </PageHead>
    <div className="stats">
      <Stat icon="check" tone="ok" v={`${p.rate}%`} l="placed" s={`${p.placed} of ${p.interested} seeking placement`} />
      <Stat icon="award" tone="info" v={p.offers} l="active offers" />
      <Stat icon="up" tone="purple" v={p.highest || '—'} l="highest CTC (LPA)" />
      <Stat icon="chart" tone="warn" v={p.avg || '—'} l="average CTC (LPA)" s={`median ${p.median || '—'}`} />
      <Stat icon="brief" v={open.length} l="open opportunities" s={`${st.drives.length} in total`} />
    </div>
    {(openReq > 0 || neverApplied > 0 || incomplete > 0 || inboxN > 0) && <div className="row wrap mb">
      {inboxN > 0 && <button className="btn" onClick={() => nav(inbox.length === 1 ? `/staff/opportunities/${inbox[0][0]}?tab=form` : '/staff/opportunities')}><Icon n="inbox" />{inboxN} Google Form {inboxN === 1 ? 'response needs' : 'responses need'} a decision</button>}
      {openReq > 0 && <button className="btn" onClick={() => nav('/staff/requests')}><Icon n="inbox" />{openReq} correction {openReq === 1 ? 'request' : 'requests'} waiting</button>}
      {neverApplied > 0 && <Chip tone="warn">{neverApplied} unplaced students have not applied anywhere yet</Chip>}
      {incomplete > 0 && <Chip tone="warn">{incomplete} profiles have no resume link</Chip>}
    </div>}
    <div className="grid2">
      <div className="card pad"><h3>Selection funnel, all opportunities</h3><Bars rows={funnel} /></div>
      <div className="card pad"><h3>Placement rate by major</h3>{bySpec.length ? <Bars rows={bySpec} fmt={(v) => `${v}%`} max={100} /> : <p className="muted">—</p>}</div>
      <div className="card pad"><h3>Closing soon</h3>{closing.length ? closing.map((d) => { const c = (st.appsByDrive.get(d.id) || []).length; return <div key={d.id} className="list-row click" style={{ cursor: 'pointer' }} onClick={() => nav(`/staff/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role} · {c} applied · {fmtDeadline(d.deadline, { short: true })}</div></div><Countdown deadline={d.deadline} /></div>; }) : <p className="muted small">No open opportunity has a deadline coming up.</p>}</div>
      <div className="card pad"><h3>Upcoming drives</h3>{upcoming.length ? upcoming.map((d) => <div key={d.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/staff/opportunities/${d.id}`)}><div className="grow"><b>{d.companyName}</b><div className="xs muted">{d.role} · {d.mode || d.venue || ''}</div></div><span className="small tnum">{fmtShort(d.driveDate)}</span><Chip tone={DS_TONE[d.status]}>{d.status}</Chip></div>) : <p className="muted small">No drive dates ahead. Add them on each opportunity.</p>}</div>
      <div className="card pad"><h3>New applications, last 24 hours</h3>{recent.n ? <>
        <div className="row wrap mb8"><b className="serif" style={{ fontSize: 28 }}>{recent.n}</b><span className="small muted">{Object.entries(recent.src).map(([k, v]) => `${v} ${{ student: 'on the portal', form: 'by Google Form', team: 'added by the team', import: 'imported' }[k] || k}`).join(', ')}</span></div>
        {recent.by.map(({ d, c }) => <div key={d.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/staff/opportunities/${d.id}`)}><div className="grow trunc"><b>{d.companyName}</b> <span className="small muted">{d.role}</span></div><span className="small">{c}</span></div>)}
      </> : <p className="muted small" style={{ margin: 0 }}>No new applications since this time yesterday.</p>}</div>
      <div className="card pad" style={{ gridColumn: '1 / -1' }}><h3>Latest offers</h3>{recentOffers.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Company</th><th>Role</th><th className="num">CTC</th><th>Date</th></tr></thead><tbody>{recentOffers.map((o) => { const s = st.sById.get(o.studentId); return <tr key={o.id}><td><b>{s ? fullName(s) : '—'}</b> <span className="xs muted">{s?.regNo}</span></td><td>{o.company}</td><td>{o.role}</td><td className="num">{lpa(o.ctc)}</td><td>{fmtShort(o.offerDate)}</td></tr>; })}</tbody></table></div> : <p className="muted small">Offers appear here as candidates reach “Selected”.</p>}</div>
    </div>
  </>;
}
