import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, PageHead } from './StaffApp.jsx';
import { Chip, Empty, Seg, CompanyLogo, ExportMenu } from '../ui.jsx';
import { todayISO } from '../lib/format.js';
import { downloadXlsx, downloadJson } from '../lib/sheets.js';
import { DS_TONE } from './Drives.jsx';
import { fmtTimeIST, hasTime, deadlineAt } from '../../shared/time.js';

// Pull a YYYY-MM-DD out of free text like "2026-11-20 10:30", "20/11/2026", "20 Nov 2026"
export function parseLooseDate(t) {
  const s = String(t || '').trim(); if (!s) return '';
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s.replace(/(\d)(st|nd|rd|th)/, '$1')); return isNaN(d) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export default function Schedule() {
  const st = useStore(); const nav = useNavigate();
  const [f, setF] = useState('upcoming');
  const today = todayISO();
  const events = useMemo(() => {
    const ev = [];
    for (const d of st.drives) {
      if (d.status === 'Cancelled') continue;
      const n = (st.appsByDrive.get(d.id) || []).filter((a) => a.stage !== 'Withdrawn').length;
      if (d.deadline) ev.push({ date: d.deadline.slice(0, 10), kind: 'Applications close', d, n, tone: 'warn', time: `${fmtTimeIST(hasTime(d.deadline) ? d.deadline : d.deadline + 'T23:59')} IST`, at: deadlineAt(d.deadline) });
      if (d.driveDate) ev.push({ date: d.driveDate, kind: 'Drive day', d, n, tone: 'brand', venue: d.venue || d.mode });
      for (const [stage, r] of Object.entries(d.rounds || {})) { const dt = parseLooseDate(r?.date); if (dt) ev.push({ date: dt, kind: stage, d, n: (st.appsByDrive.get(d.id) || []).filter((a) => a.stage === stage).length, tone: 'info', venue: r.venue, time: r.date }); }
    }
    return ev.sort((a, b) => a.date.localeCompare(b.date));
  }, [st.drives, st.appsByDrive]);
  const list = events.filter((e) => (f === 'upcoming' ? e.date >= today : f === 'past' ? e.date < today : true));
  const days = useMemo(() => { const m = new Map(); (f === 'past' ? [...list].reverse() : list).forEach((e) => { if (!m.has(e.date)) m.set(e.date, []); m.get(e.date).push(e); }); return [...m.entries()]; }, [list, f]);
  const ics = () => {
    const esc = (t) => String(t || '').replace(/[\\,;]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${st.settings.shortName} Placement Cell//LSAWS//EN`, 'CALSCALE:GREGORIAN'];
    list.forEach((e, i) => { const d = e.date.replace(/-/g, ''); const nx = new Date(e.date + 'T00:00:00Z'); nx.setUTCDate(nx.getUTCDate() + 1); const u = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'; lines.push('BEGIN:VEVENT', `UID:${e.d.id}-${i}-${d}@placement`, `DTSTAMP:${u(Date.now())}`, ...(e.at ? [`DTSTART:${u(e.at - 1800000)}`, `DTEND:${u(e.at)}`] : [`DTSTART;VALUE=DATE:${d}`]), ...(e.at ? [] : [`DTEND;VALUE=DATE:${nx.toISOString().slice(0, 10).replace(/-/g, '')}`]), `SUMMARY:${esc(`${e.d.companyName}: ${e.kind}`)}`, `DESCRIPTION:${esc(`${e.d.role || ''}${e.time ? ' · ' + e.time : ''}`)}`, ...(e.venue ? [`LOCATION:${esc(e.venue)}`] : []), 'END:VEVENT'); });
    lines.push('END:VCALENDAR');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })); a.download = `${st.settings.shortName}-placement-schedule.ics`; a.click();
  };
  const rows = () => [['Date', 'Event', 'Company', 'Role', 'Venue / time', 'Candidates', 'Status'], ...list.map((e) => [e.date, e.kind, e.d.companyName, e.d.role, [e.time, e.venue].filter(Boolean).join(' · '), e.n, e.d.status])];
  return <>
    <PageHead title="Schedule" sub="Application deadlines, drive days and every scheduled round. Add round dates on each opportunity’s Details tab.">
      <ExportMenu label="Export" onExcel={() => downloadXlsx(`${st.settings.shortName}-schedule-${todayISO()}.xlsx`, [{ name: 'Schedule', rows: rows() }])} onJson={() => downloadJson(`${st.settings.shortName}-schedule-${todayISO()}.json`, list.map((e) => ({ date: e.date, event: e.kind, company: e.d.companyName, role: e.d.role, venue: e.venue || '', time: e.time || '', candidates: e.n, opportunityId: e.d.id })))} extra={[{ label: 'Calendar (.ics)', sub: 'Import into Google Calendar or Outlook', fn: ics }]} />
    </PageHead>
    <div className="toolbar"><Seg value={f} onChange={setF} items={[{ k: 'upcoming', l: 'Upcoming', n: events.filter((e) => e.date >= today).length }, { k: 'past', l: 'Past', n: events.filter((e) => e.date < today).length }, { k: 'all', l: 'All', n: events.length }]} /></div>
    <div className="card pad">{days.length ? days.map(([date, evs]) => { const dt = new Date(date + 'T00:00:00'); return <div key={date} className="agenda-day">
      <div className="d">{dt.getDate()} <span>{dt.toLocaleDateString('en-IN', { month: 'short', weekday: 'short' })}{date === today ? ' · Today' : ''}</span></div>
      <div className="col" style={{ gap: 8 }}>{evs.map((e, i) => <div key={i} className="row" style={{ cursor: 'pointer', gap: 12 }} onClick={() => nav(`/staff/opportunities/${e.d.id}`)}>
        <CompanyLogo company={st.companyOf(e.d)} name={e.d.companyName} size={32} />
        <div className="grow"><b>{e.d.companyName}</b> <span className="muted small">{e.d.role}</span><div className="xs muted">{[e.time && e.time !== e.date ? e.time : '', e.venue].filter(Boolean).join(' · ')}{e.n ? ` · ${e.n} candidates` : ''}</div></div>
        <Chip tone={e.tone}>{e.kind}</Chip>{!(e.kind === 'Applications close' && e.d.status === 'Applications closed') && <Chip tone={DS_TONE[e.d.status]}>{e.d.status}</Chip>}
      </div>)}</div>
    </div>; }) : <Empty title={f === 'upcoming' ? 'Nothing scheduled ahead' : 'Nothing here'}>Add an apply-by date or a drive date to an opportunity, or round dates on its Details tab.</Empty>}</div>
  </>;
}
