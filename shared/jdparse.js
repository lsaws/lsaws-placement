// Reads a job description (company email, PDF or Word text) and fills an opportunity: details, job-description
// sections, eligibility and roles. Pure rules, no network: runs in the browser and in tests. The optional AI reader
// (Cloudflare Workers AI) refines the same shape; see mergeJD.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const CITIES = ['Bengaluru', 'Bangalore', 'Mumbai', 'Navi Mumbai', 'Pune', 'Chennai', 'Hyderabad', 'Secunderabad', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon', 'Noida', 'Kolkata', 'Ahmedabad', 'Kochi', 'Cochin', 'Coimbatore', 'Mysuru', 'Mysore', 'Mangaluru', 'Mangalore', 'Hosur', 'Jaipur', 'Chandigarh', 'Indore', 'Lucknow', 'Bhubaneswar', 'Visakhapatnam', 'Vijayawada', 'Thiruvananthapuram', 'Trivandrum', 'Madurai', 'Salem', 'Trichy', 'Hubli', 'Belagavi', 'Nagpur', 'Surat', 'Vadodara', 'Goa', 'Karnataka', 'Tamil Nadu', 'Kerala', 'Maharashtra', 'Pan India', 'PAN India', 'Remote'];
const SKILLS = ['Excel', 'Advanced Excel', 'PowerPoint', 'MS Word', 'MS Office', 'Power BI', 'Tableau', 'SQL', 'Python', 'R', 'SAP', 'Tally', 'Salesforce', 'CRM', 'Google Sheets', 'Communication', 'Negotiation', 'Presentation', 'Analytical thinking', 'Problem solving', 'Stakeholder management', 'Stakeholder coordination', 'Interpersonal skills', 'Leadership', 'Team management', 'Time management', 'Lead generation', 'Cold calling', 'Client relationship', 'Customer service', 'Field sales', 'B2B sales', 'Business development', 'Market research', 'Digital marketing', 'Social media', 'SEO', 'Content writing', 'Recruitment', 'Talent acquisition', 'Onboarding', 'Payroll', 'Employee engagement', 'HR operations', 'Workforce planning', 'Resource management', 'Financial modelling', 'Financial analysis', 'Valuation', 'Accounting', 'Taxation', 'GST', 'Audit', 'Internal audit', 'Compliance', 'Credit analysis', 'Risk management', 'Supply chain', 'Logistics', 'Inventory management', 'Procurement', 'Operations', 'Project management', 'Data analysis', 'Reporting', 'Invoicing', 'Kannada', 'Tamil', 'Hindi', 'Telugu', 'Malayalam', 'English'];
const SPEC_ALIASES = [[/\bh\.?r\.?(m)?\b|human resource/i, 'Human Resources'], [/\bfinance\b|\bfinancial\b|\bfintech\b/i, 'Finance'], [/\bmarketing\b|\bsales\b/i, 'Marketing'], [/business analytics|\banalytics\b|\bdata\b/i, 'Business Analytics'], [/supply chain|\bscm\b|operations|logistics/i, 'SCM / Operations'], [/health ?care|hospital/i, 'Health Care Management'], [/international business|\bib\b/i, 'International Business']];
const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|rediffmail|icloud|proton(mail)?|aol|zoho)\./i;

const pad = (n) => String(n).padStart(2, '0');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cap = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const uniq = (a) => [...new Set(a.filter(Boolean))];
const titleCase = (s) => s.replace(/\w\S*/g, (w) => (w.length > 3 || /^(and|of|the|for|in|to)$/i.test(w) ? (/^(and|of|the|for|in|to)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()) : w[0].toUpperCase() + w.slice(1).toLowerCase())).replace(/^./, (c) => c.toUpperCase());

/* ---------- dates and money ---------- */
function year4(y, today) { if (!y) return null; let n = +y; if (n < 100) n += 2000; return n; }
// First date (and time) in a piece of text → { date: 'YYYY-MM-DD', time: 'HH:mm' | '' }
export function findDateTime(s, todayYMD = new Date().toISOString().slice(0, 10)) {
  const t = String(s || '');
  const ty = +todayYMD.slice(0, 4);
  let d = null, m, rest = t;
  const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
  if ((m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) d = [+m[1], +m[2], +m[3]];
  else if ((m = t.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,]*(?:of\\s+)?${mon}[\\s\\-/.,']*(\\d{2,4})?`, 'i')))) d = [year4(m[3]), MONTHS[m[2].toLowerCase().slice(0, 3)], +m[1]];
  else if ((m = t.match(new RegExp(`${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, 'i')))) d = [year4(m[3]), MONTHS[m[1].toLowerCase().slice(0, 3)], +m[2]];
  else if ((m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/))) d = [year4(m[3]), +m[2], +m[1]];
  if (!d || !d[1] || !d[2] || d[2] > 31 || d[1] > 12) return null;
  if (!d[0]) { d[0] = ty; if (`${d[0]}-${pad(d[1])}-${pad(d[2])}` < todayYMD) d[0] = ty + 1; }
  rest = t.slice(m.index + m[0].length) + ' ' + t.slice(0, m.index);
  let time = '';
  const tm = rest.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|hrs?\b|noon)/i) || rest.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (tm) {
    let h = +tm[1]; const mi = tm[2] ? +tm[2] : 0; const ap = (tm[3] || '').toLowerCase();
    if (/^p/.test(ap) && h < 12) h += 12; if (/^a/.test(ap) && h === 12) h = 0; if (/noon/.test(ap)) h = 12;
    if (h <= 23 && mi <= 59) time = `${pad(h)}:${pad(mi)}`;
  } else if (/\b(midnight|end of (the )?day|eod)\b/i.test(rest)) time = '';
  return { date: `${d[0]}-${pad(d[1])}-${pad(d[2])}`, time };
}

const num = (s) => +String(s).replace(/,/g, '');
const kAmt = (v, k) => (k ? num(v) * 1000 : num(v));
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
// Money in a line → { lpa: [lo, hi], monthly: [lo, hi], text }
export function findMoney(s) {
  const t = String(s || '').replace(/–|—/g, '-');
  let m = t.match(/(\d{1,2}(?:\.\d{1,2})?)\s*(?:-|to)\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:lpa|l\.p\.a\.?|lakhs?|lacs?)\b/i);
  if (m) return { lpa: [+m[1], +m[2]], text: `${m[1]}–${m[2]} LPA` };
  m = t.match(/(\d{1,2}(?:\.\d{1,2})?)\s*(?:lpa|l\.p\.a\.?|lakhs?(?:\s*(?:per annum|p\.?\s?a\.?))?|lacs?)\b/i);
  if (m) return { lpa: [+m[1], +m[1]], text: `${m[1]} LPA` };
  const cur = '(?:₹|rs\\.?|inr)\\s*';
  m = t.match(new RegExp(`(?:${cur})?([\\d,]{2,7})\\s*(k)?\\s*(?:/-)?\\s*(?:-|to)\\s*(?:${cur})?([\\d,]{2,7})\\s*(k)?\\s*(?:/-)?\\s*(?:per month|/\\s*month|p\\.?\\s?m\\b|pm\\b|monthly|a month)`, 'i'));
  if (m) { const lo = kAmt(m[1], m[2] || m[4]), hi = kAmt(m[3], m[4]); if (hi >= 1000) return { monthly: [lo, hi], text: `${inr(lo)}–${inr(hi)} per month` }; }
  m = t.match(new RegExp(`${cur}([\\d,]{2,7})\\s*(k)?\\s*(?:/-)?\\s*(?:\\([^)]{0,50}\\))?\\s*(?:\\+\\s*[a-z ]+)?\\s*(?:per month|/\\s*month|p\\.?\\s?m\\b|pm\\b|monthly|a month)`, 'i'))
    || t.match(/([\d,]{2,7})\s*(k)?\s*(?:\/-)?\s*(?:per month|\/\s*month|monthly)/i);
  if (m) { const v = kAmt(m[1], m[2]); if (v >= 1000) return { monthly: [v, v], text: `${inr(v)} per month` }; }
  m = t.match(new RegExp(`${cur}([\\d,]{5,9})\\s*(?:per annum|p\\.?\\s?a\\.?|annually|/\\s*year)`, 'i'));
  if (m) { const v = num(m[1]) / 1e5; return { lpa: [v, v], text: `${+v.toFixed(2)} LPA` }; }
  return null;
}

/* ---------- lines ---------- */
const BULLET = /^\s*(?:[•●▪◦‣∙·○■□➢➤►▶✓✔❖◆◇•‣◦⁃∙*\-–—]|\(?\d{1,2}[.)]|\(?[a-z][.)]|[ivx]{1,4}[.)])\s+/i;
const isBullet = (l) => BULLET.test(l);
const stripBullet = (l) => l.replace(BULLET, '').trim();
function normalise(raw) {
  return String(raw || '').replace(/\r\n?/g, '\n').replace(/ | | /g, ' ').replace(/[-]/g, '• ').replace(/\t/g, ' ')
    .replace(/[ ]{2,}/g, ' ').replace(/​|﻿/g, '');
}
function dropFurniture(lines) {
  const count = new Map(); lines.forEach((l) => { const k = clean(l).toLowerCase(); if (k) count.set(k, (count.get(k) || 0) + 1); });
  return lines.filter((l) => {
    const k = clean(l).toLowerCase();
    if (!k) return true;
    if (/^page\s*\d+(\s*(of|\/)\s*\d+)?$|\bpage \d+ of \d+\b/.test(k)) return false;
    if (/\|\s*\d{1,3}\s*$/.test(k) && k.length < 90) return false; // "Project Operations | RMG SPOC | 1"
    if (count.get(k) > 1 && k.length < 60 && !/:$/.test(k) && /\d/.test(k)) return false;
    if (/^(scanned by|this message contains information|disclaimer|confidentiality notice)/.test(k)) return false;
    return true;
  });
}
const KV = /^([A-Za-z][A-Za-z0-9 ./&()'’-]{1,48}?)\s*[:：]\s*(.*)$/;
// Logical lines: wrapped lines joined back, blank-line double spacing ignored.
function reflow(rawLines) {
  const out = []; let blankBefore = false;
  for (const raw of rawLines) {
    const l = raw.trim();
    if (!l) { blankBefore = true; continue; }
    const prev = out[out.length - 1];
    const startsNew = !prev || isBullet(l) || KV.test(l) && l.length < 160 && !/^https?:/i.test(l) || /[.!?:;)]$/.test(prev) || looksHeading(prev) || looksHeading(l) && (blankBefore || l === l.toUpperCase())
      || (!/^[a-z(]/.test(l) && prev.length < 55);
    if (!startsNew) out[out.length - 1] = /-$/.test(prev) && /^[a-z]/.test(l) ? prev + l : prev + ' ' + l;
    else out.push(l);
    blankBefore = false;
  }
  return out;
}
function looksHeading(l) {
  const t = stripBullet(l).replace(/^\d+\.\s*/, '');
  if (!t || t.length > 64 || /[.;,]$/.test(t) || /https?:|@/.test(t)) return false;
  if (/:$/.test(t)) return true;
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && letters === letters.toUpperCase()) return true;
  return !!sectionOf(t);
}

/* ---------- sections ---------- */
const SECTIONS = [
  ['about', /^(about( us| the (company|organi[sz]ation|firm|employer))?|company (overview|profile|description|background)|who we are|our company)$/],
  ['process', /(selection|recruitment|hiring|interview) (process|rounds?)|^process$|^rounds?$/],
  ['responsibilities', /responsibilit|duties|what you('ll| will) (do|be doing)|key (tasks|activities|result areas|deliverables)|^kras?$|scope of (work|role)|day[- ]to[- ]day|job (role|functions)|the work/],
  ['requirements', /requirement|qualification|eligibility|what we('re| are) looking for|who (can|should) apply|candidate profile|must[- ]haves?|desired (profile|candidate)|competenc|prerequisite|who you are|ideal candidate/],
  ['skills', /^(key )?skills?( required| needed| set)?$|^skill ?set$|technical skills|soft skills/],
  ['perks', /benefit|perks|what we offer|compensation|salary|stipend|remuneration|why join|we offer/],
  ['timings', /timings|working (hours|days)|^shifts?$|work schedule|^duration$/],
  ['documents', /documents|what to (bring|carry)|how to apply|application (process|procedure)|to apply/],
  ['reporting', /^reporting( to)?$|^reports to$/],
  ['education', /^education(al)?( qualifications?| background)?$/],
  ['experience', /^(work )?experience( required)?$/],
  ['overview', /(position|role|job|internship|opportunity) (overview|summary|purpose|description|details|brief)|^overview$|^summary$|^the role$|^about the (role|job|position|internship|opportunity)$|^introduction$/],
];
function sectionOf(h) { const t = clean(h).replace(/^\d+[.)]\s*/, '').replace(/[:\-–]+$/, '').trim().toLowerCase(); if (t.length > 60 || /job description|^jd$/.test(t) && !/^(job description|jd)\s*[:\-–]?\s*$/.test(t) || /^(job description|jd)$/.test(t)) return null; for (const [k, re] of SECTIONS) if (re.test(t)) return k; return null; }

const KEYS = [
  ['role', /^(role|position|position title|designation|job title|job role|profile|post|opening|vacancy|title)$/],
  ['company', /^(company|company name|organi[sz]ation|employer|client|firm)$/],
  ['location', /^(job )?locations?$|^(place|location) of (work|posting)$|^work location$|^posting$|^base location$/],
  ['type', /^(job|employment|internship|engagement|position) type$|^type$|^nature of (job|employment|work)$/],
  ['duration', /^(duration|tenure|internship duration|period|internship period)$/],
  ['stipend', /stipend/],
  ['ctc', /^(ctc|package|salary|compensation|pay|remuneration|ppo( offering| ctc| package)?|fixed( pay| salary)?|offer|annual ctc)$/],
  ['deadline', /last date|deadline|apply (by|before)|closing date|due date|registration (closes|deadline)|last day to apply/],
  ['driveDate', /drive date|interview date|date of (the )?(drive|interview|visit|recruitment)|campus (date|drive)|recruitment date|reporting date/],
  ['openings', /^(no\.? of |number of )?(openings|positions|vacancies|hires|seats|headcount)$/],
  ['eligibility', /eligibility( criteria)?|^criteria$|cut-?off|academic (criteria|requirement)/],
  ['education', /^(education|educational qualification|qualification|qualifications|degree)$/],
  ['experience', /^(work )?experience( required)?$/],
  ['skills', /^(skills?( required)?|key skills|skill set)$/],
  ['bond', /bond|service agreement|commitment period/],
  ['workMode', /^(work mode|mode of work|work model|workplace|work type)$/],
  ['reporting', /^(reporting( to)?|reports to|reporting manager)$/],
  ['department', /^(department|team|function|division|vertical|business unit)$/],
  ['mode', /^(mode of (drive|interview|selection|recruitment)|interview mode|drive mode|mode)$/],
  ['venue', /^venue$/],
  ['process', /selection process|recruitment process|^rounds$|hiring process|interview process/],
  ['timings', /timings|working hours|^shift|work days|working days/],
];
const keyOf = (k) => { const t = clean(k).toLowerCase().replace(/[()]/g, ''); for (const [f, re] of KEYS) if (re.test(t)) return f; return null; };

// Lines of a section → the portal's light markdown ("- " bullets, "**Sub-heading**")
function toMarkdown(lines) {
  const out = [];
  const plainList = lines.length >= 2 && lines.every((l) => !isBullet(l) && l.length < 220 && !looksHeading(l));
  if (plainList) lines = lines.map((l) => `- ${l}`);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const nextB = lines[i + 1] && isBullet(lines[i + 1]) && !/^\s*\(?\d/.test(lines[i + 1]);
    if (/^\s*\(?(\d{1,2}|[a-z])[.)]\s+/i.test(l) && nextB && stripBullet(l).length < 48 && !/[.;,]$/.test(l)) { out.push(`**${stripBullet(l).replace(/[:\s]+$/, '')}**`); continue; }
    if (isBullet(l)) {
      let t = stripBullet(l);
      const lead = t.match(/^([A-Z][^:]{2,60}):\s+(.+)$/);
      if (lead) t = `**${lead[1]}:** ${lead[2]}`;
      out.push(`- ${t}`);
    } else if (looksHeading(l) && !sectionOf(l)) out.push(`**${stripBullet(l).replace(/^\d+\.\s*/, '').replace(/:$/, '')}**`);
    else {
      const lead = l.match(/^([A-Z][^:]{2,60}):\s+(.{20,})$/);
      out.push(lead && !keyOf(lead[1]) ? `- **${lead[1]}:** ${lead[2]}` : l);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- the reader ---------- */
export function parseJD(raw, ctx = {}) {
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const org = [ctx.orgShort, ctx.orgName, ...(ctx.orgDomains || [])].filter(Boolean).map((x) => String(x).toLowerCase());
  const isOrg = (l) => org.some((o) => o.length > 2 && l.toLowerCase().includes(o));
  const rawLines = dropFurniture(normalise(raw).split('\n'));
  // college signatures (forwarding emails): from a sign-off to the line naming the college, plus 3 lines
  const orgZone = new Set();
  rawLines.forEach((l, i) => {
    if (!isOrg(l)) return;
    orgZone.add(i);
    for (let j = i - 1; j >= Math.max(0, i - 8); j--) { orgZone.add(j); if (/^(regards|warm regards|best regards|thanks|thank you|sincerely|cheers|--)/i.test(rawLines[j].trim())) break; }
    for (let j = i + 1; j <= Math.min(rawLines.length - 1, i + 3); j++) if (!/^(-{3,}|from:|on .*wrote:)/i.test(rawLines[j].trim())) orgZone.add(j); else break;
  });
  const body = rawLines.map((l, i) => (orgZone.has(i) ? '' : l));
  const lines = reflow(body);
  const text = lines.join('\n');

  const f = {}; const jd = {}; const el = {}; const notes = []; const src = {};
  const setF = (k, v, why) => { if (v !== undefined && v !== null && v !== '' && f[k] === undefined) { f[k] = v; src[k] = why; } };

  // email headers
  const hdr = {};
  for (const l of rawLines) { const m = l.match(/^(from|subject|to|date|cc)\s*:\s*(.+)$/i); if (m && !hdr[m[1].toLowerCase()]) hdr[m[1].toLowerCase()] = m[2].trim(); }
  const fromM = String(hdr.from || '').match(/^"?([^"<]+?)"?\s*<([^>]+)>/);

  // sections and key: value lines
  const sec = {}; let cur = null; const kv = {}; const titleCands = [];
  lines.forEach((l, i) => {
    const m = l.match(KV);
    if (m && !/^https?$/i.test(m[1])) {
      const k = keyOf(m[1]);
      const v = m[2].trim();
      if (!v && (sectionOf(m[1]) || k)) { cur = sectionOf(m[1]) || ({ eligibility: 'requirements', education: 'requirements', skills: 'skills', experience: 'requirements', process: 'process', timings: 'timings', reporting: 'reporting' }[k]) || cur; return; }
      if (k && v) { if (!kv[k]) kv[k] = v; if (['eligibility', 'education', 'skills', 'experience', 'process', 'timings', 'reporting', 'bond', 'duration'].includes(k)) (sec[`kv:${k}`] = sec[`kv:${k}`] || []).push(v); cur = k === 'skills' ? 'skills' : null; return; }
    }
    const s = looksHeading(l) ? sectionOf(l) : null;
    if (s) { cur = s; return; }
    if (i < 6 && !cur && !isBullet(l) && l.length < 80 && !/^(dear|hi|hello|greetings|from|subject|to|date)\b/i.test(l)) titleCands.push(l);
    if (cur) (sec[cur] = sec[cur] || []).push(l);
    else (sec._free = sec._free || []).push(l);
  });

  // company
  const greet = text.match(/greetings from\s+(?:team\s+)?([A-Z][\w&.,'’ -]{1,60}?)(?:[!.,\n]|$)/i);
  const isA = text.match(/(?:^|\n|:\s)\s*(?!(?:We|Our|You|They|It|This|The role|The candidate|Candidates?|Interested)\b)([A-Z][A-Za-z0-9&.'’ -]{1,50}?)\s+(?:is|are)\s+(?:looking for|hiring|seeking|(?:a|an|one of)\s+(?:the\s+)?(?:leading|global|premier|renowned|fast[- ]growing|well[- ]known|trusted|top|reputed|new[- ]age|technology|multinational|[a-z]+ (?:company|firm|organi[sz]ation|group)))/);
  const subj = String(hdr.subject || '').replace(/^(re|fwd?|fw)\s*:\s*/ig, '');
  const emails = uniq((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map((e) => e.replace(/\.$/, '')));
  const extEmails = emails.filter((e) => !isOrg(e));
  const workEmail = extEmails.find((e) => !FREE_MAIL.test(e)) || (fromM && !isOrg(fromM[2]) ? fromM[2] : '') || extEmails[0] || '';
  const domainStem = (workEmail && !FREE_MAIL.test(workEmail)) ? workEmail.split('@')[1].split('.')[0] : '';
  const subjCo = subj.split(/\s*[|–:-]\s*/).find((x) => domainStem && x.toLowerCase().replace(/[^a-z]/g, '').startsWith(domainStem.toLowerCase().replace(/[^a-z]/g, '')));
  const coFromDomain = !(kv.company || subjCo || greet || isA) && !!domainStem;
  setF('companyName', clean(kv.company || subjCo || (greet && greet[1]) || (isA && !/^(we|the role|this role|the candidate|role overview)$/i.test(isA[1]) && isA[1].replace(/^.*:\s*/, '')) || (domainStem ? (domainStem.length <= 5 ? domainStem.toUpperCase() : titleCase(domainStem)) : '')).replace(/[.,]+$/, ''), coFromDomain ? 'domain' : 'text');

  // role
  const subjRole = subj.split(/\s*\|\s*/).find((x) => /\b(intern|trainee|executive|manager|analyst|associate|officer|engineer|developer|consultant|representative|specialist|coordinator|lead|role)\b/i.test(x));
  const asRole = text.match(/(?:join (?:our|the) team as|hiring (?:for )?(?:the (?:role|position) of )?|position of|role of|opening for|vacancy for|looking for (?:a|an)?)\s+(?:a |an )?([A-Z][\w&/()' –-]{3,60}?)(?:\s+(?:to|in|at|for|with|who)\b|[.,\n]|$)/);
  const RW = /\b(intern(ship)?s?|trainee|executive|manager|analyst|associate|officer|engineer|developer|consultant|representative|specialist|coordinator|lead|head|advisor|partner|spoc|recruiter|accountant|auditor|designer|operations|sales|marketing|relationship|business development)\b/i;
  const tops = lines.slice(0, 8).map((l) => clean(l.replace(/[·|•]\s*job description.*$/i, ''))).filter((l) => l.length >= 3 && l.length <= 80 && !isBullet(l) && !KV.test(l) && !/^(dear|hi|hello|greetings|from|subject|to|date|cc|fwd?|re)\b|^(job description|jd)$|^internship opportunity\b/i.test(l) && !isOrg(l) && !/[.!?]$/.test(l));
  const titleLine = tops.find((l) => RW.test(l) && l.split(' ').length <= 9) || titleCands.find((l) => !/job description|^jd$|internship opportunity$|^dear|greetings|^hi\b/i.test(l) && !isOrg(l) && l.length >= 4);
  const brand = tops.find((l, i) => !RW.test(l) && l.split(' ').length <= 3 && /^[A-Za-z][\w&.' -]+$/.test(l) && ((i === 0 && titleLine && titleLine !== l) || new RegExp(`\\b${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text.slice(text.indexOf(l) + l.length))));
  if ((!f.companyName || src.companyName === 'domain') && brand) { delete f.companyName; setF('companyName', brand === brand.toUpperCase() ? titleCase(brand) : brand, 'title'); }
  const programmeRole = text.match(/\b(?:role|position)\s*[:–-]\s*([^\n]{3,80})/i);
  setF('role', clean(kv.role || (programmeRole && programmeRole[1]) || (asRole && asRole[1]) || subjRole || (titleLine && titleLine.length < 70 ? titleLine : '')).replace(/[.:]+$/, ''), 'text');
  if (f.role && f.role === f.role.toUpperCase() && f.role.length > 4) f.role = titleCase(f.role);

  // type
  const internish = /\bintern(ship|s)?\b|\bstipend\b/i.test(`${f.role || ''} ${kv.type || ''} ${subj} ${text.slice(0, 1500)}`);
  const ppo = /\bppo\b|pre[- ]placement offer/i.test(text);
  if (kv.type && /full[- ]?time|permanent/i.test(kv.type)) setF('type', 'Full-time', 'type');
  else if (internish) setF('type', ppo ? 'Internship + PPO' : 'Internship', 'text');

  // location & work mode
  let loc = kv.location || '';
  if (!loc) { const lm = text.match(/\b(?:based (?:in|at|out of)|location\s*[-–]|work(?:ing)? (?:from|in|at))\s+([A-Z][A-Za-z ,/&]{2,60})/); if (lm) loc = lm[1]; }
  if (!loc) { const found = CITIES.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(text)); if (found.length && found.length <= 4) loc = found.join(', '); }
  if (loc) setF('location', clean(loc).replace(/[.;]+$/, '').replace(/\bBangalore\b/g, 'Bengaluru').slice(0, 120), 'text');
  const wm = `${kv.workMode || ''} ${text}`;
  setF('workMode', /\bhybrid\b/i.test(wm) ? 'Hybrid' : /\b(remote|work from home|wfh)\b/i.test(kv.workMode || '') || /\bfully remote\b|\bwork from home\b/i.test(wm) ? 'Remote' : /on[- ]?site|work from office|\bwfo\b|field[- ]based|onsite/i.test(wm) ? 'On-site' : undefined, 'text');

  // money
  const kvAt = (k) => lines.findIndex((l) => { const m = l.match(KV); return m && keyOf(m[1]) === k; });
  const near = (k) => { const i = kvAt(k); return i < 0 ? '' : lines.slice(i, i + 3).find((l) => findMoney(l)) || ''; };
  const ctcLine = (kv.ctc && findMoney(kv.ctc) ? kv.ctc : near('ctc')) || (lines.find((l) => /\b(ctc|package|lpa|per annum|lakhs?|salary|compensation|ppo)\b/i.test(l) && findMoney(l) && !/stipend/i.test(l)) || '');
  const stipLine = kv.stipend || (lines.find((l) => /stipend/i.test(l) && findMoney(l)) || '');
  const ctcM = findMoney(ctcLine);
  const stM = findMoney(stipLine) || (internish && !ctcM ? findMoney((sec.perks || []).find((l) => findMoney(l)) || '') : null);
  if (stM) setF('stipend', stM.monthly ? String(stM.monthly[1]) : '', 'stipend');
  if (ctcM?.lpa) { setF('ctc', String(+ctcM.lpa[0].toFixed(2)), 'ctc'); }
  else if (ctcM?.monthly && f.type === 'Full-time') setF('ctc', String(+((ctcM.monthly[0] * 12) / 1e5).toFixed(2)), 'ctc (from monthly pay)');
  const payBits = [stM && `Stipend ${stM.text}${kv.duration ? ` for ${clean(kv.duration).toLowerCase()}` : ''}`, ctcM && (f.type === 'Full-time' ? ctcM.text : `${ppo ? 'PPO ' : ''}${ctcM.text}`)].filter(Boolean);
  const incent = /incentive/i.test(`${ctcLine} ${text}`) && !/incentive/i.test(payBits.join(' '));
  if (payBits.length) setF('ctcText', cap(payBits.join('; ') + (incent ? ' + incentives' : ''), 200), 'money');
  if (kv.bond || /service agreement|\bbond\b/i.test(text)) {
    const bl = kv.bond || (lines.find((l) => /service agreement|\bbond\b/i.test(l)) || '');
    const bm = bl.match(/(\d+|one|two|three)[- ](?:year|yr)s?[^.;\n]{0,40}(?:service agreement|bond)|(?:service agreement|bond)[^.;\n]{0,40}?(\d+|one|two|three)[- ](?:year|yr)s?/i);
    setF('bond', bm ? cap(clean(bm[0]).replace(/^\(|\)$/g, ''), 120) : cap(clean(bl), 160), 'bond');
  }

  // dates
  const dlLine = kv.deadline || lines.find((l) => /last date|deadline|apply (by|before)|on or before|closing date|last day|submit[^.]{0,40}\bby\b|before\s+\d/i.test(l) && findDateTime(l, today)) || '';
  const dl = dlLine && findDateTime(dlLine, today);
  if (dl) setF('deadline', dl.time ? `${dl.date}T${dl.time}` : dl.date, dlLine);
  const ddLine = kv.driveDate || lines.find((l) => /drive (date|on|will be)|interviews? (date|on|will be)|(interviews?|drive|visit|recruitment|assessment|test)[^.\n]{0,40}\bon\s+(\d|[a-z]+day)|date of (the )?(drive|interview|visit)|campus (drive|visit|recruitment) (on|is|will)|will be (held|conducted) on|scheduled (on|for)/i.test(l) && findDateTime(l, today)) || '';
  const dd = ddLine && findDateTime(ddLine, today);
  if (dd && (!dl || dd.date !== dl.date)) { setF('driveDate', dd.date, ddLine); if (dd.time) notes.push(`Drive starts at ${dd.time} on ${dd.date}`); }

  // openings, mode, venue
  const op = kv.openings ? kv.openings.match(/\d+/) : text.match(/\b(\d{1,3})\+?\s*(?:openings|positions|vacancies|seats|hires|candidates will be (?:hired|selected))\b/i);
  if (op) setF('openings', op[1] || op[0], 'openings');
  const modeSrc = kv.mode || (lines.find((l) => /\b(on[- ]campus|virtual (interview|drive|round)|online (interview|drive|assessment)|video interview|pool campus|at (our|the company'?s?) office)\b/i.test(l)) || '');
  if (modeSrc) setF('mode', /pool campus/i.test(modeSrc) ? 'Pool campus (other venue)' : /virtual|online|video|zoom|teams|meet/i.test(modeSrc) ? 'Virtual' : /office|off[- ]campus/i.test(modeSrc) ? 'At company office' : /campus/i.test(modeSrc) ? 'On campus' : undefined, 'mode');
  if (kv.venue) setF('venue', cap(clean(kv.venue), 160), 'venue');

  // contact: "From: Name <email>", or the signature after a sign-off, outside college zones
  let hrName = fromM && !isOrg(fromM[2]) ? clean(fromM[1]) : '';
  let hrRole = '';
  if (!hrName) {
    for (let i = 0; i < body.length; i++) {
      if (!/^(warm |best |kind |with )?(regards|thanks|thank you|sincerely|cheers)\b/i.test(body[i].trim())) continue;
      const nxt = body.slice(i + 1, i + 5).map((x) => x.trim()).filter(Boolean);
      if (nxt[0] && /^[A-Z][A-Za-z.'’ ]{2,40}$/.test(nxt[0]) && nxt[0].split(' ').length <= 4 && !/team|department|hr$|limited|pvt|ltd/i.test(nxt[0])) { hrName = nxt[0]; hrRole = nxt[1] && nxt[1].length < 60 && !/@|\d{5}/.test(nxt[1]) ? nxt[1] : ''; break; }
    }
  }
  if (!hrName && workEmail) { const lp = workEmail.split('@')[0]; if (/^[a-z]+[._][a-z]+$/i.test(lp)) hrName = titleCase(lp.replace(/[._]/, ' ')); }
  const phones = uniq(body.map((l) => l).join('\n').match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g) || []).map((p) => p.replace(/[^\d+]/g, '').replace(/^\+?91(?=\d{10}$)/, ''));
  setF('hrName', hrName, 'contact'); setF('hrEmail', workEmail, 'contact'); setF('hrPhone', phones[0] || '', 'contact');
  if (hrRole) notes.push(`Contact's role: ${hrRole}`);
  const links = uniq((text.match(/https?:\/\/[^\s)>\]"']+/g) || []).filter((u) => !isOrg(u) && !/\.(png|jpe?g|gif)$/i.test(u)));
  const applyLink = links.find((u) => /forms\.gle|docs\.google\.com\/forms|apply|careers|jobs|lever\.co|greenhouse|workday|naukri|unstop|superset/i.test(u));
  if (applyLink) notes.push(`Company apply link: ${applyLink}`);
  if (/link to apply|apply here|apply (using|through|via) the link/i.test(text) && !applyLink) notes.push('The email mentions an apply link that was not in the pasted text (it is usually a hidden hyperlink): copy it from the email.');

  // eligibility
  const qual = lines.filter((l) => /educat|eligib|qualif|graduat|batch|students|nominat|criteria|degree|who can apply|open to|pursuing|passing out|class of|candidates|%|percent|cgpa|backlog/i.test(l)).join('\n') + '\n' + (kv.eligibility || '') + '\n' + (kv.education || '') + '\n' + subj;
  const pctAll = qual.match(/(\d{2}(?:\.\d+)?)\s*%\s*(?:(?:and|&)\s*above\s*)?(?:throughout|in all|across|all through|in each|consistently|in every)/i);
  if (pctAll) { el.min10 = el.min12 = el.minUG = el.minPG = +pctAll[1]; }
  const listPct = qual.match(/(\d{2}(?:\.\d+)?)\s*%\s*(?:(?:and|&)\s*above\s*)?(?:in|for)\s+([^\n.]{3,80})/i);
  if (listPct && !pctAll) {
    const what = listPct[2].toLowerCase(); const v = +listPct[1];
    if (/10th|\bx\b|sslc|class 10|ssc/.test(what)) el.min10 = v;
    if (/12th|\bxii\b|puc|hsc|class 12|diploma/.test(what)) el.min12 = v;
    if (/\bug\b|graduation|degree|bachelor/.test(what)) el.minUG = v;
    if (/\bpg\b|post ?grad|mba|pgdm|master/.test(what)) el.minPG = v;
  }
  const one = (re, k) => { const m = qual.match(re); if (m && el[k] === undefined) el[k] = +m[1]; };
  one(/(?:10th|\bx\b|sslc|class 10|ssc)[^%\d\n]{0,25}(\d{2}(?:\.\d+)?)\s*%/i, 'min10');
  one(/(?:12th|\bxii\b|puc|hsc|class 12)[^%\d\n]{0,25}(\d{2}(?:\.\d+)?)\s*%/i, 'min12');
  one(/(?:\bug\b|graduation|degree|bachelor'?s?)[^%\d\n]{0,25}(\d{2}(?:\.\d+)?)\s*%/i, 'minUG');
  one(/(?:\bpg\b|post[- ]?graduation|mba|pgdm|current (?:programme|course))[^%\d\n]{0,25}(\d{2}(?:\.\d+)?)\s*%/i, 'minPG');
  if (/no (?:active |standing |live |current )?backlogs?|backlogs? (?:are )?not allowed|zero backlogs?|without (?:any )?backlogs?/i.test(qual)) el.maxBacklogs = 0;
  else { const bk = qual.match(/(?:up to|max(?:imum)?|not more than)\s*(\d)\s*(?:active )?backlogs?/i); if (bk) el.maxBacklogs = +bk[1]; }
  if (/\b(female|women|girl)s?\b[^.\n]{0,25}\bonly\b|\bonly\s+(female|women|girl)/i.test(text)) el.genders = ['Female'];
  else if (/\b(male)\b[^.\n]{0,25}\bonly\b|\bonly\s+male\b/i.test(text)) el.genders = ['Male'];
  const progs = ctx.programmes || ['MBA', 'PGDM', 'MCA', 'M.Com'];
  const courses = progs.filter((p) => new RegExp(`(^|[^A-Za-z])${p.replace('.', '\\.?')}([^A-Za-z]|$)`, 'i').test(qual));
  if (courses.length) el.courses = courses;
  const specText = qual.match(/(?:mba|pgdm|pg|specializ|specialis|major|stream|graduates?|students?|in)\s*[-–(/]?\s*((?:[A-Za-z&/,. ]{2,40}))/gi) || [];
  const specs = uniq(SPEC_ALIASES.filter(([re]) => specText.some((x) => re.test(x)) || re.test(subj)).map(([, s]) => (ctx.specs || []).find((x) => x.toLowerCase() === s.toLowerCase()) || ((ctx.specs || []).length ? (ctx.specs || []).find((x) => x.toLowerCase().includes(s.split(' ')[0].toLowerCase())) : s)));
  if (specs.length && specs.length <= 3 && /(mba|pgdm|pg)\s*[-–(/]?\s*(h\.?r|human|finance|marketing|analytics|operations|scm)|(h\.?r|human resources?|finance|marketing|analytics|operations)\s*(graduates|students|specializ|specialis|major|stream|candidates|only)|specializ|specialis/i.test(`${qual} ${subj}`)) el.specs = specs;
  const yrs = uniq((qual.match(/\b20(2[4-9]|3[0-2])\b/g) || []));
  if (yrs.length && ctx.batches?.length) {
    const live = ctx.batches.filter((b) => !/alumni/i.test(b.status || ''));
    const bs = live.filter((b) => yrs.some((y) => String(b.name).endsWith(y.slice(2)) || String(b.name).endsWith(y))).map((b) => b.name);
    if (bs.length) el.batches = bs;
  }

  // job description sections
  if (!sec.responsibilities && !sec.requirements) {
    const from = (sec.overview || []).filter((l) => isBullet(l)).length >= 4 ? 'overview' : '_free';
    const fl = sec[from] || [];
    const firstBullet = fl.findIndex((l) => isBullet(l));
    if (fl.filter((l) => isBullet(l)).length >= 4 && firstBullet >= 0) {
      let st0 = firstBullet; while (st0 > 0 && looksHeading(fl[st0 - 1]) && !isOrg(fl[st0 - 1])) st0--;
      sec.responsibilities = fl.slice(st0).filter((l) => !/^(warm |best )?regards|^thanks/i.test(l));
      sec[from] = fl.slice(0, st0);
    }
  }
  const md = (k) => (sec[k] ? toMarkdown(sec[k]) : '');
  jd.responsibilities = md('responsibilities');
  jd.requirements = [md('requirements'), (sec['kv:eligibility'] || []).map((x) => `- ${x}`).join('\n'), (sec['kv:education'] || []).map((x) => `- Education: ${x}`).join('\n'), (sec['kv:experience'] || []).map((x) => `- Experience: ${x}`).join('\n'), sec.skills ? toMarkdown(sec.skills) : ''].filter(Boolean).join('\n');
  jd.perks = [md('perks'), payBits.length ? '' : ''].filter(Boolean).join('\n');
  jd.timings = [kv.duration ? `Duration: ${clean(kv.duration)}` : '', md('timings'), (sec['kv:timings'] || []).join('; ')].filter(Boolean).join('\n');
  jd.documents = md('documents');
  const reportsTo = clean(kv.reporting || (sec.reporting || []).map(stripBullet).join('; ') || '');
  jd.education = clean(kv.education || (sec.education || []).map(stripBullet).join('; ') || '').slice(0, 300);
  jd.experience = clean(kv.experience || (sec.experience || []).map(stripBullet).join('; ') || (/\bfreshers?\b/i.test(text) ? 'Freshers' : '')).slice(0, 300);
  const proc = md('process') || (sec['kv:process'] || []).join('\n');
  if (proc) setF('process', proc.slice(0, 2000), 'process');
  // about & overview
  const free = (sec._free || []).filter((l) => !/^(dear|hi|hello|greetings|warm regards|regards|thanks|from:|to:|date:|subject:|cc:)/i.test(l) && !isOrg(l) && !KV.test(l) && l.length > 40);
  const aboutPara = md('about') || (isA ? clean((text.slice(text.indexOf(isA[0].replace(/^[\s:]+/, ''))).split('\n')[0]) || '').replace(/^[:\s]+/, '') : '') || free.find((l) => f.companyName && l.toLowerCase().startsWith(f.companyName.toLowerCase().split(' ')[0]) && /\b(is|are)\b/.test(l)) || '';
  jd.about = cap(aboutPara, 1200);
  const ov = md('overview') || free.filter((l) => l !== aboutPara && l !== l.toUpperCase() && /\b(we are|seeking|looking for|invite|opportunity|this role|the role|you will|responsible|position|internship|hiring)\b/i.test(l)).slice(0, 3).join('\n\n');
  jd.overview = cap([ov, reportsTo ? `Reports to: ${reportsTo}` : ''].filter(Boolean).join('\n\n'), 1600);
  // skills list
  const skillSrc = `${sec.skills ? sec.skills.join(' ') : ''} ${jd.requirements} ${kv.skills || ''} ${text}`;
  jd.skills = SKILLS.filter((s) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(skillSrc)).filter((s, _, a) => !a.some((o) => o !== s && o.toLowerCase().includes(s.toLowerCase()) && o.length > s.length)).slice(0, 12);
  if (f.type !== 'Full-time' && kv.duration) notes.push(`Duration: ${clean(kv.duration)}`);
  if (kv.department) notes.push(`Department: ${clean(kv.department)}`);

  for (const k of Object.keys(jd)) if (!jd[k] || (Array.isArray(jd[k]) && !jd[k].length)) delete jd[k];
  for (const k of Object.keys(f)) if (f[k] === undefined || f[k] === '') delete f[k];
  return { fields: f, jd, eligibility: el, notes, sources: src, looksLikeJD: !!(jd.responsibilities || jd.requirements), mail: !!(hdr.from || hdr.subject || /^(dear|hi|hello)\b.*[,!]?\s*$/im.test(text) || /^(warm |best |kind )?regards\b/im.test(String(raw))) };
}

// Several documents at once (an email plus attached JDs). Two or more JDs with different titles → one role each.
export function parseDocs(docs, ctx = {}) {
  const parts = docs.filter((d) => String(d.text || '').trim()).map((d) => ({ name: d.name || 'Pasted text', ...parseJD(d.text, ctx) }));
  if (!parts.length) return null;
  const jds0 = parts.filter((p) => p.looksLikeJD && p.fields.role);
  const jds = jds0.filter((p) => !p.mail).length ? jds0.filter((p) => !p.mail) : jds0;
  const distinct = uniq(jds.map((p) => p.fields.role.toLowerCase()));
  const out = { fields: {}, jd: {}, eligibility: {}, notes: [], sources: {}, roles: [], docs: parts.map((p) => ({ name: p.name, role: p.fields.role || '', jd: p.looksLikeJD })) };
  // email-like documents first for company/contact/dates; JD documents first for the description
  const ctxFirst = [...parts].sort((a, b) => a.looksLikeJD - b.looksLikeJD);
  for (const p of ctxFirst) { for (const [k, v] of Object.entries(p.fields)) if (out.fields[k] === undefined || (k === 'companyName' && out.sources.companyName === 'domain' && p.sources.companyName !== 'domain')) { out.fields[k] = v; out.sources[k] = k === 'companyName' ? p.sources.companyName : `${p.name}`; } for (const [k, v] of Object.entries(p.eligibility)) if (out.eligibility[k] === undefined) out.eligibility[k] = v; out.notes.push(...p.notes); }
  out.notes = uniq(out.notes);
  if (!out.fields.type) out.fields.type = 'Full-time';
  if (distinct.length >= 2) {
    const plain = (s) => String(s || '').toLowerCase();
    const allText = docs.map((d) => d.text).join('\n');
    out.roles = jds.filter((p, i, a) => a.findIndex((x) => plain(x.fields.role) === plain(p.fields.role)) === i).map((p, i) => {
      const name = p.fields.role;
      const paren = (name.match(/\(([A-Z]{2,6})\)/) || [])[1];
      const acr = name.replace(/\([^)]*\)/g, '').split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join('');
      const words = plain(name.replace(/\([^)]*\)/g, '')).split(/[^a-z]+/).filter((w) => w.length > 2 && !/^(and|the|for|real|estate)$/.test(w));
      const hits = (l) => { const pl = plain(l); return (words.length && words.every((w) => pl.includes(w))) || (paren && new RegExp(`\\b${paren}\\b`).test(l)) || (acr.length >= 2 && new RegExp(`\\b${acr}\\b`).test(l)); };
      const payLines = allText.split('\n').filter((l) => findMoney(l) && hits(l));
      const payLine = payLines.sort((a, b) => a.length - b.length)[0];
      const mm = payLine ? findMoney(payLine) : (p.fields.ctcText ? findMoney(p.fields.ctcText) : null);
      const ctc = mm?.lpa ? (mm.lpa[0] === mm.lpa[1] ? `${mm.lpa[0]}` : `${mm.lpa[0]}–${mm.lpa[1]}`) : mm?.monthly ? (mm.monthly[0] === mm.monthly[1] ? `${+((mm.monthly[0] * 12) / 1e5).toFixed(2)}` : `${+((mm.monthly[0] * 12) / 1e5).toFixed(2)}–${+((mm.monthly[1] * 12) / 1e5).toFixed(2)}`) : '';
      return { id: 'r' + (i + 1) + Math.random().toString(36).slice(2, 6), name: cap(name, 80), ctc, openings: p.fields.openings || '', note: cap([mm?.text, /incentive/i.test(payLine || '') ? 'incentives' : ''].filter(Boolean).join(' + '), 200) };
    });
    const joined = out.roles.map((r) => r.name.replace(/\s*\([^)]*\)/g, '')).join(' / ');
    out.fields.role = joined.length <= 80 ? joined : `Campus hiring – ${out.roles.length} roles`;
    const by = (k) => jds.filter((p) => p.jd[k]).map((p) => `**${p.fields.role}**\n${p.jd[k]}`).join('\n\n');
    out.jd.overview = jds.map((p) => `**${p.fields.role}** – ${String(p.jd.overview || '').split(/(?<=\.)\s/)[0] || ''}`).join('\n\n');
    for (const k of ['responsibilities', 'requirements', 'perks', 'timings', 'documents']) { const v = by(k); if (v) out.jd[k] = v; }
    const first = (k) => parts.map((p) => p.jd[k]).find(Boolean);
    for (const k of ['about', 'reporting', 'education', 'experience']) if (first(k)) out.jd[k] = first(k);
    out.jd.skills = uniq(parts.flatMap((p) => p.jd.skills || [])).slice(0, 14);
  } else {
    const jdFirst = [...parts].sort((a, b) => b.looksLikeJD - a.looksLikeJD);
    for (const k of ['about', 'overview', 'responsibilities', 'requirements', 'perks', 'timings', 'documents', 'reporting', 'education', 'experience']) {
      const vals = uniq(jdFirst.map((p) => p.jd[k]).filter(Boolean));
      if (vals.length) out.jd[k] = k === 'requirements' ? vals.join('\n') : vals[0];
    }
    out.jd.skills = uniq(parts.flatMap((p) => p.jd.skills || [])).slice(0, 14);
    // the JD document's own title wins over a role guessed from an email
    const jdRole = jds[0]?.fields.role; const mailRole = parts.find((p) => p.mail && p.fields.role)?.fields.role;
    if (mailRole) out.fields.role = mailRole; else if (jdRole) out.fields.role = jdRole;
  }
  if (!out.jd.skills?.length) delete out.jd.skills;
  return out;
}

// Combine the rule reader with the AI reader: the AI wins for wording (role, sections, about), the rules win for
// things they read exactly (emails, phones, dates, percentages) unless they found nothing.
export function mergeJD(rule, ai) {
  if (!ai) return rule;
  const out = JSON.parse(JSON.stringify(rule || { fields: {}, jd: {}, eligibility: {}, notes: [], roles: [] }));
  const exact = new Set(['hrEmail', 'hrPhone', 'deadline', 'driveDate', 'ctc', 'stipend']);
  for (const [k, v] of Object.entries(ai.fields || {})) { if (v === '' || v == null) continue; if (exact.has(k) && out.fields[k]) continue; out.fields[k] = v; out.sources = { ...(out.sources || {}), [k]: 'AI' }; }
  for (const [k, v] of Object.entries(ai.jd || {})) { if (!v || (Array.isArray(v) && !v.length)) continue; out.jd[k] = v; }
  for (const [k, v] of Object.entries(ai.eligibility || {})) { if (v === '' || v == null || (Array.isArray(v) && !v.length)) continue; if (out.eligibility[k] === undefined || out.eligibility[k] === '' || (Array.isArray(out.eligibility[k]) && !out.eligibility[k].length)) out.eligibility[k] = v; }
  if (Array.isArray(ai.roles) && ai.roles.length > 1 && (!out.roles || out.roles.length < ai.roles.length)) out.roles = ai.roles;
  out.notes = uniq([...(out.notes || []), ...(ai.notes || [])]);
  out.ai = true;
  return out;
}
