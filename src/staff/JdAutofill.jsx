import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Modal, Icon, Chip, useToast } from '../ui.jsx';
import { get, post } from '../lib/api.js';
import { readDocText, JD_ACCEPT } from '../lib/docread.js';
import { parseDocs, mergeJD } from '../../shared/jdparse.js';
import { programmesOf, specialisationsOf } from '../../shared/structure.js';
import { describeEligibility, DEFAULT_ELIGIBILITY } from '../../shared/eligibility.js';
import { fmtDeadline } from '../../shared/time.js';
import { JD_SECTIONS } from '../components/JobDescription.jsx';

const FIELDS = [
  ['companyName', 'Company'], ['role', 'Role / designation'], ['type', 'Type'], ['location', 'Job location'], ['workMode', 'Work mode'],
  ['ctc', 'CTC (LPA)'], ['ctcText', 'Pay details shown to students'], ['stipend', 'Stipend per month'], ['bond', 'Bond / service agreement'],
  ['deadline', 'Apply by (IST)'], ['driveDate', 'Drive date'], ['mode', 'Drive mode'], ['venue', 'Venue'], ['openings', 'Openings'],
  ['hrName', 'HR name'], ['hrEmail', 'HR email'], ['hrPhone', 'HR phone'], ['process', 'Selection process'],
];
const SECTIONS = [...JD_SECTIONS.map((s) => [s.k, s.l]), ['education', 'Education'], ['experience', 'Experience']];
const show = (k, v) => (k === 'deadline' ? `${fmtDeadline(v)}` : k === 'ctc' ? `${v} LPA` : k === 'stipend' ? `₹${(+v).toLocaleString('en-IN')}` : String(v));
const brief = (v) => { const t = String(v || '').replace(/\*\*/g, '').replace(/\n+/g, ' · '); return t.length > 180 ? t.slice(0, 178) + '…' : t; };

// "Fill from JD": paste the company's email / JD or drop the files; the portal reads them and fills the opportunity.
export default function JdAutofill({ d, onApply, onClose }) {
  const st = useStore(); const toast = useToast();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]); // { file, name, text?, error? }
  const [busy, setBusy] = useState('');
  const [res, setRes] = useState(null);
  const [pick, setPick] = useState({});
  const [ai, setAi] = useState(null);
  const [useAi, setUseAi] = useState(true);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef();
  useEffect(() => { get('ai/status').then((x) => setAi(x)).catch(() => setAi({ ai: false })); }, []);

  const ctx = useMemo(() => {
    const s = st.settings; const dom = [];
    for (const u of [s.website, s.contactEmail]) { const m = String(u || '').match(/(?:@|\/\/)(?:www\.)?([\w.-]+\.[a-z]{2,})/i); if (m) dom.push(m[1].toLowerCase()); }
    return { orgShort: s.shortName, orgName: s.orgName, orgDomains: dom, programmes: programmesOf(s.structure), specs: specialisationsOf(s.structure), batches: (s.structure?.batches || []).map((b) => ({ name: b.name, status: b.status })), today: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) };
  }, [st.settings]);

  const addFiles = (list) => { const arr = Array.from(list || []); setFiles((f) => [...f, ...arr.filter((x) => !f.some((y) => y.name === x.name)).map((file) => ({ file, name: file.name }))].slice(0, 8)); };
  const read = async () => {
    setBusy('Reading the files…');
    try {
      const docs = [];
      if (text.trim()) docs.push({ name: 'Pasted text', text });
      const fl = [...files];
      for (const x of fl) { try { x.text = x.text ?? await readDocText(x.file); x.error = ''; docs.push({ name: x.name, text: x.text }); } catch (e) { x.error = e.message; } }
      setFiles(fl);
      if (!docs.length) { toast(fl.some((x) => x.error) ? fl.find((x) => x.error).error : 'Paste the email or JD, or add a file', { bad: true }); return; }
      setBusy('Finding the details…');
      let r = parseDocs(docs, ctx);
      let aiNote = '';
      if (ai?.ai && useAi) {
        setBusy('Asking the AI reader…');
        try { const a = await post('ai/jd', { docs }); if (a.ai) r = mergeJD(r, a.result); else if (a.error) aiNote = a.error; } catch (e) { aiNote = 'The AI reader could not answer; the built-in reader was used.'; }
      }
      r.aiNote = aiNote;
      // choose what to fill: everything found, but not over what is already typed (unless the editor field is empty)
      const p = {};
      const isDefault = (k) => (k === 'type' && d.type === 'Full-time') || (k === 'workMode' && d.workMode === 'On-site');
      for (const [k] of FIELDS) if (r.fields[k] !== undefined) p[`f:${k}`] = !String(d[k] ?? '').trim() || String(d[k]) === String(r.fields[k]) || (!d.id && isDefault(k));
      for (const [k] of SECTIONS) if (r.jd[k]) p[`jd:${k}`] = !String(d.jd?.[k] ?? '').trim();
      if (r.jd.skills?.length) p['jd:skills'] = !(d.jd?.skills || []).length;
      if (Object.keys(r.eligibility || {}).length) p.elig = true;
      if (r.roles?.length > 1) p.roles = !(d.roles || []).length;
      if (r.notes?.length) p.notes = true;
      setPick(p); setRes(r);
    } finally { setBusy(''); }
  };

  const apply = () => {
    const out = {}; let n = 0;
    for (const [k] of FIELDS) if (pick[`f:${k}`]) { out[k] = res.fields[k]; n++; }
    const jd = { ...(d.jd || {}) };
    for (const [k] of SECTIONS) if (pick[`jd:${k}`]) { jd[k] = res.jd[k]; n++; }
    if (pick['jd:skills']) { jd.skills = [...new Set([...(d.jd?.skills || []), ...res.jd.skills])]; n++; }
    out.jd = jd;
    if (pick.elig) { out.eligibility = { ...DEFAULT_ELIGIBILITY(), ...(d.eligibility || {}), ...res.eligibility }; n++; }
    if (pick.roles) { out.roles = res.roles; out.roleMode = 'multi'; out.maxRoles = Math.min(2, res.roles.length); n++; }
    if (pick.notes) out.internalNotes = [d.internalNotes, ...res.notes.map((x) => `• ${x}`)].filter(Boolean).join('\n');
    if (!d.received) out.received = ctx.today;
    const c = st.companies.find((x) => out.companyName && (x.name.toLowerCase() === out.companyName.toLowerCase() || x.name.toLowerCase().startsWith(out.companyName.toLowerCase() + ' ') || out.companyName.toLowerCase().startsWith(x.name.toLowerCase() + ' ')));
    if (c) { out.companyName = c.name; out.companyId = c.id; }
    onApply(out, n);
  };

  const n = Object.values(pick).filter(Boolean).length;
  const row = (key, label, value, current) => <label key={key} className={`af-row ${pick[key] ? 'on' : ''}`}>
    <input type="checkbox" checked={!!pick[key]} onChange={(e) => setPick({ ...pick, [key]: e.target.checked })} />
    <span className="af-l">{label}</span>
    <span className="af-v">{value}{current ? <span className="af-cur">Now: {current}</span> : null}</span>
  </label>;

  return <Modal size="xwide" title="Fill from the job description" sub="Paste the company’s email or JD, or add the files they sent. The portal finds the details; you choose what goes into the opportunity." onClose={onClose}
    footer={res ? <><button className="btn ghost" onClick={() => setRes(null)}><Icon n="arrowL" />Back</button><span className="grow small muted">{n} items ticked{res.ai ? ' · read with AI' : ' · read by the portal'}</span><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!n} onClick={apply}><Icon n="check" />Fill the opportunity</button></>
      : <><span className="grow small muted">{ai?.ai ? <label className="check" style={{ display: 'inline-flex' }}><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />Use AI for better wording (Cloudflare Workers AI)</label> : ai ? 'Read by the portal. AI reading can be switched on by the admin (see the guide).' : ''}</span><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!busy || (!text.trim() && !files.length)} onClick={read}><Icon n="filter" />{busy || 'Read and fill'}</button></>}>
    {!res ? <div className="af-in">
      <textarea className="textarea af-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Paste the email or JD here: the whole thing, signatures and all.\n\nThe portal picks out the company, role, pay, stipend, PPO, bond, apply-by date and time, drive date, location, HR contact, eligibility (programmes, specialisations, batch, X / XII / UG / PG %, backlogs), and the description sections.'} />
      <div className="col" style={{ gap: 8 }}>
      <div className={`af-drop ${drag ? 'drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }} onClick={() => fileRef.current?.click()} role="button" tabIndex={0}>
        <Icon n="up" size={20} /><b>Add the JD files</b><span className="small muted">PDF, Word (.docx) or text · several at once (one per role is fine)</span>
        <input ref={fileRef} type="file" hidden multiple accept={JD_ACCEPT} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {files.length > 0 && <div className="af-files">{files.map((x) => <div key={x.name} className="af-file"><Icon n="file" /><span className="grow trunc">{x.name}</span>{x.error ? <span className="xs" style={{ color: 'var(--bad)' }}>{x.error}</span> : x.text ? <span className="xs muted">{x.text.length.toLocaleString()} characters</span> : null}<button className="btn ghost sm" onClick={() => setFiles(files.filter((y) => y !== x))} aria-label="Remove"><Icon n="x" /></button></div>)}</div>}
      </div>
    </div>
    : <div className="af-out">
      {res.aiNote && <div className="note warn small">{res.aiNote}</div>}
      {res.docs?.length > 1 && <p className="small muted" style={{ margin: 0 }}>Read {res.docs.length} documents: {res.docs.map((x) => x.name + (x.role ? ` (${x.role})` : '')).join(', ')}.</p>}
      <div className="af-grid">
        <section><h4>Details</h4>
          {FIELDS.filter(([k]) => res.fields[k] !== undefined).map(([k, l]) => row(`f:${k}`, l, show(k, res.fields[k]), String(d[k] ?? '').trim() && String(d[k]) !== String(res.fields[k]) && !(!d.id && ((k === 'type' && d.type === 'Full-time') || (k === 'workMode' && d.workMode === 'On-site'))) ? show(k, d[k]) : ''))}
          {!Object.keys(res.fields).length && <p className="small muted">No details found.</p>}
          {Object.keys(res.eligibility || {}).length > 0 && <><h4 className="mt">Eligibility</h4>{row('elig', 'Who can apply', <span className="row wrap" style={{ gap: 4 }}>{describeEligibility({ ...DEFAULT_ELIGIBILITY(), ...(d.eligibility || {}), ...res.eligibility }).slice(0, -1).map((x) => <Chip key={x} tone="brand">{x}</Chip>)}</span>)}</>}
          {res.roles?.length > 1 && <><h4 className="mt">Roles ({res.roles.length})</h4>{row('roles', 'Students rank up to 2', <span className="col" style={{ gap: 2 }}>{res.roles.map((r) => <span key={r.id}><b>{r.name}</b>{r.ctc ? ` · ${r.ctc} LPA` : ''}{r.note ? <span className="muted"> · {r.note}</span> : ''}</span>)}</span>, (d.roles || []).length ? `${d.roles.length} roles` : '')}</>}
        </section>
        <section><h4>Job description</h4>
          {SECTIONS.filter(([k]) => res.jd[k]).map(([k, l]) => row(`jd:${k}`, l, brief(res.jd[k]), String(d.jd?.[k] || '').trim() ? 'already written' : ''))}
          {res.jd.skills?.length > 0 && row('jd:skills', 'Skills', <span className="row wrap" style={{ gap: 4 }}>{res.jd.skills.map((x) => <Chip key={x}>{x}</Chip>)}</span>, (d.jd?.skills || []).length ? `${d.jd.skills.length} skills (added to them)` : '')}
          {!SECTIONS.some(([k]) => res.jd[k]) && <p className="small muted">No description sections found.</p>}
          {res.notes?.length > 0 && <><h4 className="mt">To check</h4>{row('notes', 'Add to internal notes', <ul className="af-notes">{res.notes.map((x) => <li key={x}>{x}</li>)}</ul>)}</>}
        </section>
      </div>
      <p className="xs muted" style={{ margin: 0 }}>Nothing is saved yet: the opportunity form is filled and you can change anything before saving. Fields you already typed are left alone unless you tick them.</p>
    </div>}
  </Modal>;
}
