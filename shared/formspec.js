// The default Google Form for an opportunity: one description used by both the copy-paste script and the
// one-click "Create the form" button. Question titles are chosen so the portal's header matcher (fields.js)
// maps each answer to the right profile field; keep the wording if you edit them.
import { describeEligibility } from './eligibility.js';
import { programmesOf, specialisationsOf } from './structure.js';
import { stageList } from './stages.js';
import { fmtDeadline } from './time.js';
import { mapHeaders } from './fields.js';
import { ROLE_QUESTION } from './roles.js';

const uniq = (a) => [...new Set(a.filter(Boolean))];
const clean = (s, n = 300) => String(s ?? '').replace(/\*\*/g, '').replace(/\s+\n/g, '\n').trim().slice(0, n);

function roleItem(d) {
  const roles = (d.roles || []).map((r) => r.name).filter(Boolean);
  if (!roles.length) return [];
  const multi = (d.roleMode === 'multi') && roles.length > 1;
  if (!multi) return [{ type: 'choice', title: 'Role applying for', help: 'Choose one role', choices: roles, required: true }];
  const picks = Math.min(+d.maxRoles || roles.length, roles.length);
  const rows = Array.from({ length: picks }, (_, i) => `${['1st', '2nd', '3rd'][i] || `${i + 1}th`} choice`);
  return [{ type: 'grid', title: 'Role preference', help: 'Pick your first choice in the first row. Leave lower rows empty if you want fewer roles.', rows, columns: roles }];
}

export function questionItems(d) {
  return (d.questions || []).filter((q) => q && q.label).map((q) => {
    const base = { title: clean(q.label, 280), required: !!q.required };
    if (q.type === 'yesno') return { ...base, type: 'choice', choices: ['Yes', 'No'] };
    if (q.type === 'select') { const c = uniq(String(q.options || '').split(',').map((x) => x.trim())); return c.length ? { ...base, type: 'choice', choices: c } : { ...base, type: 'text' }; }
    if (q.type === 'textarea') return { ...base, type: 'para' };
    if (q.type === 'number') return { ...base, type: 'text', valid: 'number' };
    if (q.type === 'url') return { ...base, type: 'text', valid: 'url' };
    return { ...base, type: 'text' };
  });
}

export function formTitle(d, settings = {}) {
  return clean(`${d.companyName || ''} – ${d.role || d.title || 'Opportunity'} | Application${settings.shortName ? ` (${settings.shortName})` : ''}`, 200);
}

export function formDescription(d, settings = {}) {
  const pay = d.ctcText || (d.ctc ? `${d.ctc} LPA` : '') || (d.stipend ? `Stipend ${d.stipend}` : '');
  const facts = [
    ['Role', d.role || d.title], ['Type', d.type], ['Location', [d.location, d.workMode].filter(Boolean).join(' · ')], ['Pay', pay],
    ['Apply by', d.deadline ? `${fmtDeadline(d.deadline)} IST` : ''], ['Drive date', d.driveDate || ''],
  ].filter(([, v]) => v).map(([k, v]) => `• ${k}: ${v}`);
  const roles = (d.roles || []).filter((r) => r.name).map((r) => `• ${r.name}${r.ctc ? ` – ${r.ctc} LPA` : ''}`);
  const overview = clean(d.jd?.overview || d.description || '', 700);
  const rounds = stageList(d).filter((s) => !/^(applied|selected|placed|offer|joined|internship started)/i.test(s));
  return clean([
    `${d.companyName || ''} is hiring through the ${[settings.shortName, settings.unit].filter(Boolean).join(' ') || 'placement cell'}.`,
    facts.join('\n'),
    roles.length ? `Roles:\n${roles.join('\n')}` : '',
    overview,
    `Who can apply: ${describeEligibility(d.eligibility).join('; ')}`,
    rounds.length ? `Selection: ${rounds.join(' → ')}` : '',
    'Sign in with your Google account (your college email if you have one). Fill every detail exactly as in your college records: the placement cell checks them against your profile.',
  ].filter(Boolean).join('\n\n'), 4000);
}

// Everything the default form asks, in order. Types: section | text | para | choice | list | checks | date | grid.
export function buildFormSpec(d, settings = {}) {
  const st = settings.structure;
  const batches = d.eligibility?.batches?.length ? d.eligibility.batches : [settings.currentBatch].filter(Boolean);
  const progs = uniq(batches.length ? batches.flatMap((b) => programmesOf(st, b)) : programmesOf(st));
  const programmes = d.eligibility?.courses?.length ? d.eligibility.courses : progs;
  const specList = uniq(programmes.flatMap((c) => (batches.length ? batches : [null]).flatMap((b) => specialisationsOf(st, b, c))));
  const specs = uniq([...(specList.length ? specList : ['Finance', 'Marketing', 'Human Resources', 'Business Analytics', 'SCM / Operations']), 'Other']);
  const S = (title, help) => ({ type: 'section', title, help });
  const T = (title, help, o = {}) => ({ type: 'text', title, help, required: true, ...o });
  const O = (title, help, o = {}) => ({ type: 'text', title, help, required: false, ...o });
  const C = (title, choices, help, o = {}) => ({ type: 'choice', title, choices, help, required: true, ...o });
  const items = [
    S('Identity and programme', 'Exactly as in your college records.'),
    T('Full name', 'As in college records'),
    T('University register number', 'Capital letters, no spaces', { valid: 'regno' }),
    C('Programme', programmes.length ? programmes : ['MBA', 'PGDM']),
    { type: 'list', title: 'Specialisation – Major', choices: specs, required: true },
    { type: 'list', title: 'Specialisation – Minor', choices: [...specs, 'None'], required: true },
    C('Gender', ['Male', 'Female', 'Other']),
    { type: 'date', title: 'Date of birth', required: true },
    S('Contact'),
    T('Mobile number', '10-digit number', { valid: 'phone' }),
    T('WhatsApp number', 'Same as mobile if identical', { valid: 'phone' }),
    O('Alternative email', 'Optional', { valid: 'email' }),
    T('Home city', 'City or town of your permanent address'),
    T('Home state'),
    T('Current location', 'Where you stay now (area, city)'),
    O('LinkedIn profile', 'Optional: your profile link', { valid: 'url' }),
    S('Class X and XII'),
    T('10th percentage', 'Number between 0 and 100 (CGPA × 9.5 if you only have CGPA)', { valid: 'pct' }),
    O('10th board', 'CBSE / ICSE / State / Other'),
    T('Year of passing Class X', '4-digit year', { valid: 'year' }),
    T('12th percentage', 'Number between 0 and 100. Diploma holders: enter the diploma %', { valid: 'pct' }),
    O('12th board', 'CBSE / ICSE / State / Other'),
    T('12th year of passing', '4-digit year', { valid: 'year' }),
    S('Graduation and current programme'),
    T('UG course', 'Example: B.Com, BBA, B.E. (CSE)'),
    O('Graduation stream', 'Optional'),
    T('Graduation percentage', 'Aggregate %, number between 0 and 100', { valid: 'pct' }),
    T('Graduation year of passing', '4-digit year', { valid: 'year' }),
    T('UG institute', 'College name'),
    T('University name', 'UG university'),
    O('PG percentage', 'MBA / PGDM % so far (leave empty if results are not out)', { valid: 'pct' }),
    T('Number of active backlogs', '0 if none', { valid: 'count' }),
    C('Educational gap', ['Yes', 'No'], 'Any gap in your studies?'),
    S('Experience and skills'),
    C('Have you done any internship?', ['Yes', 'No']),
    O('Internship company', 'If yes, company name'),
    O('Internship role', 'If yes, role or area'),
    O('Internship duration', 'Example: 2 months'),
    C('Work experience', ['Yes', 'No'], 'Full-time work experience before this programme'),
    O('Years of experience', 'If yes (example: 1.5 years)'),
    O('Key skills', 'Example: Excel, Power BI, negotiation'),
    O('Certifications', 'Optional'),
  ];
  const roleQ = roleItem(d);
  const extra = questionItems(d);
  if (roleQ.length || extra.length) items.push(S(`For ${d.companyName || 'this opportunity'}`, 'Questions from the company and the placement cell.'), ...roleQ, ...extra);
  items.push(
    S('Resume and declaration'),
    T('Resume link for this application', 'Google Drive link set to “Anyone with the link can view”. Leave the portal resume as is; this one is only for this company.', { valid: 'url' }),
    { type: 'checks', title: 'Declaration', choices: ['I confirm these details are accurate and I will attend every round of the selection process.'], required: true },
  );
  return {
    title: formTitle(d, settings),
    description: formDescription(d, settings),
    confirmation: `Thank you. Your application for ${clean(d.companyName, 80)} is recorded with the placement cell. Watch your email and the placement group for the next steps.`,
    items,
  };
}

// What a form must match: roles and the opportunity's own questions. When this changes after the form was made,
// the Google Form tab offers to update the form.
export function formSig(d) {
  return JSON.stringify([(d.roles || []).map((r) => r.name), d.roleMode === 'multi' ? +d.maxRoles || 0 : 1, (d.questions || []).map((q) => [q.label, q.type, q.options || '', !!q.required])]);
}

const normT = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
// Same question, worded slightly differently? ("…the company portal?" and "…the company portal (link in the description)?")
const qKey = (t) => String(t || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export function sameQuestion(a, b) { const x = qKey(a), y = qKey(b); if (!x || !y) return false; return x === y || (x.length >= 12 && y.startsWith(x)) || (y.length >= 12 && x.startsWith(y)); }
// A connected form's own questions → new questions for the opportunity (profile fields, role, resume, name,
// email and declaration are left out: the portal already handles those).
export function importFormItems(d, items) {
  const have = new Set((d.questions || []).map((q) => normT(q.label)));
  const similar = (t) => (d.questions || []).some((q) => sameQuestion(q.label, t));
  const list = (Array.isArray(items) ? items : []).filter((x) => x && x.title).slice(0, 120);
  const { map } = mapHeaders(list.map((x) => x.title));
  const out = [];
  for (const it of list) {
    const t = String(it.title).replace(/\s+/g, ' ').trim().slice(0, 280);
    const type = String(it.type || '').toUpperCase();
    const roleNames = (d.roles || []).map((r) => normT(r.name));
    const isRoleQ = ROLE_QUESTION.test(t) && (/GRID/.test(type) || (it.choices || []).some((c) => roleNames.includes(normT(c))) || /^(role|position|profile)s?\s*(applying for|applied for|preference|preferred|choice)?\s*\??$/i.test(t));
    if (!t || have.has(normT(t)) || similar(t) || map[it.title] || isRoleQ) continue;
    if (/declar|resume|\bcv\b|email address|^e-?mail$|consent|i (confirm|agree|hereby)/i.test(t)) continue;
    if (/GRID|SECTION|PAGE_BREAK|IMAGE|VIDEO/.test(type)) continue;
    const ch = (it.choices || []).map((c) => String(c).replace(/,/g, ' ').trim()).filter(Boolean).slice(0, 40);
    let q;
    if (/MULTIPLE_CHOICE|LIST/.test(type) && ch.length) q = ch.length === 2 && ch.map((c) => c.toLowerCase()).sort().join() === 'no,yes' ? { type: 'yesno', options: '' } : { type: 'select', options: ch.join(', ') };
    else if (/PARAGRAPH/.test(type)) q = { type: 'textarea', options: '' };
    else if (/FILE_UPLOAD/.test(type)) q = { type: 'url', options: '' };
    else q = { type: 'text', options: '' };
    out.push({ id: 'q' + Math.random().toString(36).slice(2, 9), label: t, required: !!it.required, fromForm: true, ...q });
    have.add(normT(t));
    if (out.length >= 30) break;
  }
  return out;
}

// Apps Script that turns a spec into a Google Form. Shared by the per-opportunity script and the account web app.
// (Plain functions without template strings so it can be embedded as text.)
export const FORM_BUILDER_GS = String.raw`
/** Makes a new Google Form from the portal's description of it. */
function buildForm_(spec) {
  var form = FormApp.create(spec.title);
  form.setDescription(spec.description || '');
  try { form.setEmailCollectionType(FormApp.EmailCollectionType.VERIFIED); } catch (err) { form.setCollectEmail(true); }
  form.setShowLinkToRespondAgain(false).setProgressBar(true).setAllowResponseEdits(false);
  if (spec.confirmation) form.setConfirmationMessage(spec.confirmation);
  var first = true;
  (spec.items || []).forEach(function (q) { addItem_(form, q, first); if (q.type === 'section') first = false; });
  return form;
}

function addItem_(form, q, first) {
  var it;
  if (q.type === 'section') {
    it = first ? form.addSectionHeaderItem() : form.addPageBreakItem();
    it.setTitle(q.title); if (q.help) it.setHelpText(q.help);
    return it;
  }
  if (q.type === 'para') it = form.addParagraphTextItem();
  else if (q.type === 'choice') it = form.addMultipleChoiceItem().setChoiceValues(q.choices);
  else if (q.type === 'list') it = form.addListItem().setChoiceValues(q.choices);
  else if (q.type === 'checks') it = form.addCheckboxItem().setChoiceValues(q.choices);
  else if (q.type === 'date') it = form.addDateItem();
  else if (q.type === 'grid') {
    it = form.addGridItem().setRows(q.rows).setColumns(q.columns);
    try { it.setValidation(FormApp.createGridValidation().setHelpText('One role per row, each role once.').requireLimitOneResponsePerColumn().build()); } catch (err) { /* older forms */ }
  } else it = form.addTextItem();
  it.setTitle(q.title);
  if (q.help) it.setHelpText(q.help);
  if (q.required && q.type !== 'grid') it.setRequired(true);
  if (q.valid && (q.type === 'text' || !q.type)) {
    var v = FormApp.createTextValidation();
    if (q.valid === 'pct') v.setHelpText('Enter a number between 0 and 100.').requireNumberBetween(0, 100);
    else if (q.valid === 'year') v.setHelpText('Enter a 4-digit year.').requireNumberBetween(1980, 2035);
    else if (q.valid === 'count') v.setHelpText('Enter a whole number (0 if none).').requireNumberBetween(0, 40);
    else if (q.valid === 'number') v.setHelpText('Enter a number.').requireNumber();
    else if (q.valid === 'phone') v.setHelpText('Enter a 10-digit mobile number.').requireTextMatchesPattern('^[6-9][0-9]{9}$');
    else if (q.valid === 'email') v.setHelpText('Enter an email address.').requireTextIsEmail();
    else if (q.valid === 'url') v.setHelpText('Paste a full link starting with https://').requireTextIsUrl();
    else if (q.valid === 'regno') v.setHelpText('Capital letters and numbers only, no spaces.').requireTextMatchesPattern('^[A-Za-z0-9/-]{4,30}$');
    it.setValidation(v.build());
  }
  return it;
}

/** For a form someone already made: adds what the portal needs, at the top, unless it is there. Returns the titles added. */
function addPortalQuestions_(form, roles, picks) {
  var added = [];
  try { form.setEmailCollectionType(FormApp.EmailCollectionType.VERIFIED); } catch (err) { try { form.setCollectEmail(true); } catch (e2) { /* ignore */ } }
  var items = form.getItems();
  var has = function (re) { return items.filter(function (i) { return re.test(i.getTitle()); }); };
  var pos = 0;
  var text = function (title, help, re, req) {
    if (has(re).length) return;
    var it = form.addTextItem().setTitle(title).setHelpText(help).setRequired(req !== false);
    form.moveItem(it.getIndex(), pos++); added.push(title);
  };
  text('University register number', 'Exactly as on your college ID', /register|reg\.? ?no|usn|enrol|roll ?no/i);
  text('Full name', 'As in college records', /full name|^name\b|student name|name of the student|candidate name/i);
  text('Mobile number', '10-digit number', /mobile|phone|contact number|whatsapp/i);
  text('Resume link for this application', 'Optional. Google Drive link set to “Anyone with the link”. Leave empty to use the resume on your portal profile.', /resume|\bcv\b/i, false);
  if (!roles || !roles.length) return added;
  var old = has(/\b(role|roles|position|preference)\b/i)[0];
  if ((picks || 1) <= 1) {
    var it = old && old.getType() === FormApp.ItemType.MULTIPLE_CHOICE ? old.asMultipleChoiceItem() : form.addMultipleChoiceItem().setTitle('Role applying for');
    it.setChoiceValues(roles).setRequired(true).setHelpText('Choose one role');
    if (!old) { form.moveItem(it.getIndex(), pos++); added.push('Role applying for'); }
  } else {
    var rows = []; for (var i = 1; i <= picks; i++) rows.push((['1st', '2nd', '3rd'][i - 1] || (i + 'th')) + ' choice');
    var g = old && old.getType() === FormApp.ItemType.GRID ? old.asGridItem() : form.addGridItem().setTitle('Role preference');
    g.setRows(rows).setColumns(roles).setHelpText('Pick your first choice in the first row. Leave lower rows empty if you want fewer roles.');
    try { g.setValidation(FormApp.createGridValidation().requireLimitOneResponsePerColumn().build()); } catch (err) { /* older forms */ }
    if (!old) { form.moveItem(g.getIndex(), pos++); added.push('Role preference'); }
  }
  return added;
}

/** Adds the opportunity's own questions that the form doesn't have yet (matched by title). Returns titles added. */
function syncPortalQuestions_(form, items) {
  var key = function (t) { return String(t || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); };
  var same = function (a, b) { var x = key(a), y = key(b); return !!x && !!y && (x === y || (x.length >= 12 && y.indexOf(x) === 0) || (y.length >= 12 && x.indexOf(y) === 0)); };
  var list = form.getItems();
  var added = [];
  (items || []).forEach(function (q) {
    var ex = null; list.forEach(function (i) { if (!ex && same(i.getTitle(), q.title)) ex = i; });
    if (ex) {
      try { if (q.type === 'choice' && ex.getType() === FormApp.ItemType.MULTIPLE_CHOICE) ex.asMultipleChoiceItem().setChoiceValues(q.choices); } catch (err) { /* leave it */ }
      return;
    }
    addItem_(form, q, false); added.push(q.title);
  });
  return added;
}

/** The form's questions, so the portal can add the ones it doesn't have. */
function formItems_(form) {
  return form.getItems().map(function (it) {
    var t = String(it.getType());
    var o = { title: it.getTitle(), type: t, required: false, choices: [] };
    try {
      if (t === 'MULTIPLE_CHOICE') { var m = it.asMultipleChoiceItem(); o.required = m.isRequired(); o.choices = m.getChoices().map(function (c) { return c.getValue(); }); }
      else if (t === 'LIST') { var l = it.asListItem(); o.required = l.isRequired(); o.choices = l.getChoices().map(function (c) { return c.getValue(); }); }
      else if (t === 'CHECKBOX') { var c2 = it.asCheckboxItem(); o.required = c2.isRequired(); o.choices = c2.getChoices().map(function (c) { return c.getValue(); }); }
      else if (t === 'TEXT') o.required = it.asTextItem().isRequired();
      else if (t === 'PARAGRAPH_TEXT') o.required = it.asParagraphTextItem().isRequired();
      else if (t === 'DATE') o.required = it.asDateItem().isRequired();
    } catch (err) { /* keep the basics */ }
    return o;
  }).filter(function (o) { return ['SECTION_HEADER', 'PAGE_BREAK', 'IMAGE', 'VIDEO'].indexOf(o.type) < 0; }).slice(0, 120);
}

/** Collects one response as question/answer pairs for the portal. */
function answers_(response) {
  return response.getItemResponses().map(function (ir) {
    var item = ir.getItem();
    var v = ir.getResponse();
    if (item.getType() === FormApp.ItemType.FILE_UPLOAD) v = [].concat(v).map(function (id) { return 'https://drive.google.com/open?id=' + id; });
    if (item.getType() === FormApp.ItemType.GRID && Array.isArray(v)) v = v.filter(function (x) { return x; });
    if (Array.isArray(v)) v = v.map(function (x) { return Array.isArray(x) ? x.join(' ') : x; }).join(', ');
    return { q: item.getTitle(), a: String(v) };
  });
}

function payload_(key, form, response) {
  return {
    key: key, formId: form.getId(), formTitle: form.getTitle(), formUrl: form.getPublishedUrl(),
    responseId: response.getId(), timestamp: response.getTimestamp().toISOString(),
    respondentEmail: response.getRespondentEmail() || '', answers: answers_(response),
  };
}

function postJson_(url, body) {
  return UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
}

function postRetry_(url, body) {
  for (var i = 0; i < 3; i++) {
    try { var res = postJson_(url, body); if (res.getResponseCode() < 500) return res; } catch (err) { /* retry */ }
    Utilities.sleep(2000 * (i + 1));
  }
  return null;
}
`;
