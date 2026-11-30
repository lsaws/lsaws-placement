import { Field, RichText, TagInput, Markdown, Chip, CompanyLogo } from '../ui.jsx';
import { fmtDate, lpa } from '../lib/format.js';
import { fmtDeadline } from '../../shared/time.js';

export const JD_SECTIONS = [
  { k: 'about', l: 'About the company', ph: 'Who they are, what they do, size, notable clients…', rows: 4 },
  { k: 'overview', l: 'Role overview', ph: 'What this role is for and who it reports to.', rows: 4 },
  { k: 'responsibilities', l: 'Key responsibilities', ph: '- Manage a portfolio of retail clients\n- Achieve monthly sales targets\n- …', rows: 7 },
  { k: 'requirements', l: 'Who should apply', ph: '- MBA / PGDM (Marketing or Finance)\n- Good communication in English and Kannada\n- …', rows: 6 },
  { k: 'perks', l: 'Pay, perks & benefits', ph: '- Fixed CTC 4.2 LPA + incentives\n- Travel allowance\n- Health insurance', rows: 4 },
  { k: 'timings', l: 'Work location, shift & timings', ph: 'e.g. Bengaluru (Whitefield), 6 days a week, 9:30 am – 6:30 pm', rows: 3 },
  { k: 'documents', l: 'Documents to carry', ph: '- 3 printed copies of resume\n- Original marks cards and ID proof\n- 2 passport photos', rows: 4 },
  { k: 'reporting', l: 'Reporting instructions & dress code', ph: 'Report at 9:00 am to the seminar hall in formals.', rows: 3 },
];
export const SKILL_SUGGESTIONS = ['Communication', 'Excel', 'Advanced Excel', 'Power BI', 'Tableau', 'SQL', 'Python', 'Sales', 'Negotiation', 'Client handling', 'Financial analysis', 'Tally', 'GST', 'Recruitment', 'Payroll', 'Digital marketing', 'SEO', 'Social media', 'Supply chain', 'Inventory management', 'Kannada', 'Hindi', 'Two-wheeler'];

export function JDEditor({ d, setD }) {
  const jd = d.jd || {};
  const set = (k, v) => setD({ ...d, jd: { ...jd, [k]: v } });
  const filled = JD_SECTIONS.filter((s) => String(jd[s.k] || '').trim()).length + (jd.skills?.length ? 1 : 0);
  return <div className="col" style={{ gap: 18 }}>
    <div className="note">Write it the way students should read it. Use the toolbar for bold text and bullet lists; paste from the company’s mail or PDF and press <b>Tidy paste</b>. {filled}/{JD_SECTIONS.length + 1} sections filled.</div>
    <Field label="Skills the company is looking for"><TagInput value={jd.skills || []} onChange={(v) => set('skills', v)} suggestions={SKILL_SUGGESTIONS} placeholder="Type a skill and press Enter" /></Field>
    <div className="grid2" style={{ gap: 18 }}>
      {JD_SECTIONS.map((s) => <Field key={s.k} label={s.l}><RichText label={s.l} value={jd[s.k]} onChange={(v) => set(s.k, v)} placeholder={s.ph} rows={s.rows} /></Field>)}
    </div>
    <Field label="Anything else (free text)" hint="Older opportunities may have their description here"><RichText label="Description" value={d.description} onChange={(v) => setD({ ...d, description: v })} rows={4} /></Field>
    <Field label="Selection process (in words)"><RichText label="Selection process" value={d.process} onChange={(v) => setD({ ...d, process: v })} rows={3} placeholder="e.g. Online aptitude test → Group discussion → HR interview. Results within a week." /></Field>
  </div>;
}

export function hasJD(d) { return !!(d.description || d.process || (d.jd && (JD_SECTIONS.some((s) => String(d.jd[s.k] || '').trim()) || d.jd.skills?.length))); }

export function JDFacts({ d }) {
  const f = [
    ['Pay', d.ctcText || (d.ctc ? lpa(d.ctc) : d.stipend ? `Stipend ${d.stipend}` : '—')],
    ['Location', [d.location, d.workMode].filter(Boolean).join(' · ') || '—'],
    ['Type', d.type || '—'],
    ['Openings', d.openings || '—'],
    ['Apply by', d.deadline ? `${fmtDeadline(d.deadline)} IST` : '—'],
    ['Drive date', d.driveDate ? fmtDate(d.driveDate) : '—'],
  ];
  if (d.bond) f.push(['Bond', d.bond]);
  return <dl className="facts">{f.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function JDView({ d, company }) {
  const jd = d.jd || {};
  const secs = JD_SECTIONS.filter((s) => String(jd[s.k] || '').trim());
  return <div className="jd">
    <div className="row" style={{ gap: 14 }}>
      <CompanyLogo company={company} name={d.companyName} logoV={d.logoV} id={d.companyId} size={52} />
      <div><h3 className="serif" style={{ fontSize: 20, margin: 0 }}>{d.role || d.title}</h3><div className="muted small">{d.companyName}{(company?.website || d.website) && <> · <a href={company?.website || d.website} target="_blank" rel="noreferrer">{String(company?.website || d.website).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></>}</div></div>
    </div>
    <JDFacts d={d} />
    {jd.skills?.length > 0 && <section><h4>Skills</h4><div className="skills">{jd.skills.map((x) => <Chip key={x} tone="brand">{x}</Chip>)}</div></section>}
    {secs.map((s) => <section key={s.k}><h4>{s.l}</h4><Markdown text={jd[s.k]} /></section>)}
    {d.description && <section><h4>{secs.length ? 'More details' : 'About the role'}</h4><Markdown text={d.description} /></section>}
    {d.process && <section><h4>Selection process</h4><Markdown text={d.process} /></section>}
    {d.jdLink && <section><a className="btn" href={d.jdLink} target="_blank" rel="noreferrer">Open the full job description</a></section>}
    {!secs.length && !d.description && !d.process && !jd.skills?.length && <p className="muted small">The placement cell has not added a job description yet.</p>}
  </div>;
}
