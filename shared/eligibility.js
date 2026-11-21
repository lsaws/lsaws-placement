// Eligibility engine — same code runs in the browser (live preview, student portal) and on the server (apply guard).
import { normReg } from './fields.js';

export const DEFAULT_ELIGIBILITY = () => ({
  courses: [],          // [] = any programme
  specs: [],            // [] = any specialisation
  specMode: 'any',      // 'any' = major OR minor matches, 'major' = major must match
  batches: [],
  genders: [],
  min10: '', min12: '', minUG: '', minPG: '',
  maxBacklogs: '',      // '' = no limit, 0 = no backlogs allowed
  ugCourses: '',        // comma list, e.g. "BCom, BBA" ('' = any)
  placedPolicy: 'block',// block | allow | dream
  dreamCtc: '',         // dream: allowed if this drive's CTC >= dreamCtc (LPA)
  maxOffers: 2,         // used when placedPolicy = dream
  requireResume: true,
  include: [],          // register numbers always eligible (override)
  exclude: [],          // register numbers never eligible
});

const n = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);
const lc = (v) => String(v ?? '').trim().toLowerCase();

// student: profile object (with placementStatus); ctx: { offers: number of active offers, drive }
export function checkEligibility(student, elig, ctx = {}) {
  const e = { ...DEFAULT_ELIGIBILITY(), ...(elig || {}) };
  const reasons = [];
  const reg = normReg(student.regNo);
  if (e.exclude?.map(normReg).includes(reg)) return { ok: false, reasons: ['Not eligible for this opportunity (set by the placement team)'] };
  if (e.include?.map(normReg).includes(reg)) return { ok: true, reasons: [], override: true };

  const st = student.placementStatus || 'Unplaced';
  if (['Opted out', 'Debarred', 'Higher studies'].includes(st)) reasons.push(`Placement status is "${st}"`);
  if (st === 'Placed' || (ctx.offers || 0) > 0) {
    if (e.placedPolicy === 'block') reasons.push('Already placed');
    else if (e.placedPolicy === 'dream') {
      const ctc = n(ctx.drive?.ctc);
      if (n(e.dreamCtc) != null && (ctc == null || ctc < n(e.dreamCtc))) reasons.push(`Placed students may apply only to offers of ${e.dreamCtc} LPA or more`);
      if ((ctx.offers || 0) >= (n(e.maxOffers) || 2)) reasons.push(`Already holds ${ctx.offers} offers`);
    }
  }
  if (e.courses?.length && !e.courses.includes(student.course)) reasons.push(`Open to ${e.courses.join(', ')} only`);
  if (e.specs?.length) {
    const hit = e.specMode === 'major' ? e.specs.includes(student.spec1) : (e.specs.includes(student.spec1) || e.specs.includes(student.spec2));
    if (!hit) reasons.push(`Specialisation must be ${e.specs.join(' / ')}${e.specMode === 'major' ? ' (as major)' : ''}`);
  }
  if (e.batches?.length && !e.batches.includes(student.batch)) reasons.push(`Open to batch ${e.batches.join(', ')}`);
  if (e.genders?.length && !e.genders.includes(student.gender)) reasons.push(`Open to ${e.genders.join(' / ')} candidates`);
  const minChk = (key, label, min) => { if (n(min) == null) return; const v = n(student[key]); if (v == null) reasons.push(`${label} not on your profile (minimum ${min}%)`); else if (v < n(min)) reasons.push(`${label} ${v}% is below ${min}%`); };
  minChk('tenthPct', 'Class X', e.min10); minChk('twelfthPct', 'Class XII', e.min12); minChk('ugPct', 'UG', e.minUG); minChk('pgPct', 'Current programme', e.minPG);
  if (n(e.maxBacklogs) != null && (n(student.backlogs) || 0) > n(e.maxBacklogs)) reasons.push(n(e.maxBacklogs) === 0 ? 'No active backlogs allowed' : `More than ${e.maxBacklogs} backlogs`);
  if (lc(e.ugCourses)) {
    const want = lc(e.ugCourses).split(/[,;/]+/).map((x) => x.replace(/[^a-z]/g, '')).filter(Boolean);
    const have = lc(student.ugCourse).replace(/[^a-z]/g, '');
    if (!want.some((w) => have.includes(w) || w.includes(have) && have)) reasons.push(`UG degree must be ${e.ugCourses}`);
  }
  if (e.requireResume && !student.resumeUrl) reasons.push('Resume link missing on your profile');
  return { ok: reasons.length === 0, reasons };
}

export function describeEligibility(elig) {
  const e = { ...DEFAULT_ELIGIBILITY(), ...(elig || {}) }, out = [];
  if (e.courses.length) out.push(e.courses.join(', '));
  if (e.specs.length) out.push(`${e.specs.join(' / ')}${e.specMode === 'major' ? ' (major)' : ''}`);
  if (e.batches.length) out.push(`Batch ${e.batches.join(', ')}`);
  if (e.genders.length) out.push(e.genders.join(' / '));
  if (n(e.min10) != null) out.push(`X ≥ ${e.min10}%`);
  if (n(e.min12) != null) out.push(`XII ≥ ${e.min12}%`);
  if (n(e.minUG) != null) out.push(`UG ≥ ${e.minUG}%`);
  if (n(e.minPG) != null) out.push(`Current programme ≥ ${e.minPG}%`);
  if (n(e.maxBacklogs) != null) out.push(n(e.maxBacklogs) === 0 ? 'No backlogs' : `≤ ${e.maxBacklogs} backlogs`);
  if (lc(e.ugCourses)) out.push(`UG: ${e.ugCourses}`);
  out.push(e.placedPolicy === 'allow' ? 'Placed students allowed' : e.placedPolicy === 'dream' ? `Dream rule${e.dreamCtc ? ` (≥ ${e.dreamCtc} LPA)` : ''}` : 'Unplaced only');
  return out;
}
