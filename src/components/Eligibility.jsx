import { Field, Toggles } from '../ui.jsx';
import { COURSES, SPECIALIZATIONS, GENDERS } from '../../shared/fields.js';
import { allProgrammes, allSpecialisations } from '../../shared/structure.js';
import { DEFAULT_ELIGIBILITY, checkEligibility } from '../../shared/eligibility.js';

// Eligibility / filter criteria editor. mode='drive' shows placed-student policy; mode='filter' is for ad-hoc filtering.
export function EligibilityFields({ value, onChange, batches = [], mode = 'drive', structure = null }) {
  const v = { ...DEFAULT_ELIGIBILITY(), ...(value || {}) };
  const progOpts = structure ? [...new Set([...allProgrammes(structure), ...v.courses])] : COURSES;
  const specOpts = structure ? [...new Set([...allSpecialisations(structure), ...v.specs])] : SPECIALIZATIONS.filter((s) => s !== 'Other');
  const set = (k) => (x) => onChange({ ...v, [k]: x && x.target ? x.target.value : x });
  return <div className="col" style={{ gap: 14 }}>
    <Field label="Programme" hint="Leave all off for every programme"><Toggles options={progOpts} value={v.courses} onChange={set('courses')} /></Field>
    <Field label="Specialisation" hint={v.specs.length ? (v.specMode === 'major' ? 'Student’s major must be one of these' : 'Major or minor may match') : 'Leave all off for every specialisation'}>
      <Toggles options={specOpts} value={v.specs} onChange={set('specs')} />
      {v.specs.length > 0 && <div className="row mt8"><label className="check"><input type="radio" checked={v.specMode !== 'major'} onChange={() => onChange({ ...v, specMode: 'any' })} />Major or minor</label><label className="check"><input type="radio" checked={v.specMode === 'major'} onChange={() => onChange({ ...v, specMode: 'major' })} />Major only</label></div>}
    </Field>
    {batches.length > 0 && <Field label="Batch"><Toggles options={batches} value={v.batches} onChange={set('batches')} /></Field>}
    <Field label="Gender" hint="Only if the company asked for it"><Toggles options={GENDERS} value={v.genders} onChange={set('genders')} /></Field>
    <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}>
      <Field label="Min. Class X %"><input className="input" inputMode="decimal" value={v.min10} onChange={set('min10')} placeholder="Any" /></Field>
      <Field label="Min. Class XII %"><input className="input" inputMode="decimal" value={v.min12} onChange={set('min12')} placeholder="Any" /></Field>
      <Field label="Min. UG %"><input className="input" inputMode="decimal" value={v.minUG} onChange={set('minUG')} placeholder="Any" /></Field>
      <Field label="Min. current programme %"><input className="input" inputMode="decimal" value={v.minPG} onChange={set('minPG')} placeholder="Any" /></Field>
      <Field label="Max. backlogs"><input className="input" inputMode="numeric" value={v.maxBacklogs} onChange={set('maxBacklogs')} placeholder="Any" /></Field>
    </div>
    <Field label="UG degree" hint="Comma separated, e.g. BCom, BBA. Leave empty for any degree."><input className="input" value={v.ugCourses} onChange={set('ugCourses')} placeholder="Any degree" /></Field>
    {mode === 'drive' && <>
      <Field label="Students who already have an offer">
        <select className="select" value={v.placedPolicy} onChange={set('placedPolicy')}>
          <option value="block">Not allowed (one student, one offer)</option>
          <option value="dream">Allowed for dream offers only</option>
          <option value="allow">Allowed</option>
        </select>
      </Field>
      {v.placedPolicy === 'dream' && <div className="form-grid"><Field label="Dream offer from (LPA)" hint="Placed students may apply if this opportunity’s CTC is at least this"><input className="input" inputMode="decimal" value={v.dreamCtc} onChange={set('dreamCtc')} /></Field><Field label="Max. offers per student"><input className="input" inputMode="numeric" value={v.maxOffers} onChange={set('maxOffers')} /></Field></div>}
      <label className="check"><input type="checkbox" checked={v.requireResume} onChange={(e) => onChange({ ...v, requireResume: e.target.checked })} />Resume link must be on the profile</label>
    </>}
  </div>;
}

export const eligibleFor = (student, elig, offers, drive) => checkEligibility(student, elig, { offers, drive });

// Ad-hoc filter (Students page, add-candidates picker). Eligibility rules plus a few record filters.
export function matches(student, f, { offers = 0, account } = {}) {
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = `${student.firstName} ${student.lastName} ${student.regNo} ${student.email} ${student.mobile} ${student.collegeId} ${student.city} ${student.skills} ${student.prefRoles}`.toLowerCase();
    if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
  }
  if (f.status?.length && !f.status.includes(student.placementStatus || 'Unplaced')) return false;
  if (f.locked === 'yes' && !student.locked) return false;
  if (f.locked === 'no' && student.locked) return false;
  if (f.verified === 'yes' && !student.verified) return false;
  if (f.verified === 'no' && student.verified) return false;
  if (f.resume === 'yes' && !student.resumeUrl) return false;
  if (f.resume === 'no' && student.resumeUrl) return false;
  if (f.account === 'yes' && !account) return false;
  if (f.account === 'no' && account) return false;
  if (f.relocate === 'yes' && student.relocate !== 'Yes') return false;
  if (f.elig) {
    const r = checkEligibility(student, { ...f.elig, placedPolicy: 'allow', requireResume: false, include: [], exclude: [] }, { offers });
    if (!r.ok) return false;
  }
  return true;
}
