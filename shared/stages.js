// Selection-process stages. Defaults are LS Forge's pipeline; each opportunity can add/rename/reorder rounds.
export const FORGE_STAGES = ['Profile Submitted', 'Applied', 'Shortlisted', 'Interview Scheduled', 'Attended', 'Selected', 'Placed'];
export const CLOSED_OUTCOMES = ['Not Shortlisted', 'Rejected', 'No Response', 'No-Show', 'Withdrawn', 'Offer Declined'];

// Rounds the team can drop into a drive's pipeline with one click
export const ROUND_LIBRARY = ['Pre-Placement Talk', 'Online Test', 'Aptitude Test', 'Psychometric Test', 'Group Discussion', 'Case Study', 'Technical Interview', 'Personal Interview', 'Managerial Round', 'HR Interview', 'Final Interview', 'Document Verification'];

export const PRESETS = {
  forge: { label: 'LS Forge default', stages: FORGE_STAGES },
  campus: { label: 'Campus drive (Test → GD → PI)', stages: ['Applied', 'Shortlisted', 'Attended', 'Online Test', 'Group Discussion', 'Personal Interview', 'Selected', 'Placed'] },
  interview: { label: 'Interview only', stages: ['Applied', 'Shortlisted', 'Technical Interview', 'HR Interview', 'Selected', 'Placed'] },
  internship: { label: 'Internship', stages: ['Applied', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Internship Started'] },
};

// Stages from which the student counts as having an offer.
export const OFFER_STAGES = ['Selected', 'Placed', 'Offer Released', 'Joined', 'Internship Started'];

export const stageList = (drive) => (drive?.stages?.length ? drive.stages : FORGE_STAGES);
export const isClosed = (s) => CLOSED_OUTCOMES.includes(s);
export const stageIndex = (drive, s) => stageList(drive).indexOf(s);
// the stage that triggers the offer: first OFFER_STAGES entry present in the drive, else last stage
export function offerStage(drive) {
  const l = stageList(drive);
  return l.find((s) => OFFER_STAGES.includes(s)) || l[l.length - 1];
}
export function reachedOffer(drive, s) {
  if (isClosed(s)) return false;
  const i = stageIndex(drive, s), o = stageIndex(drive, offerStage(drive));
  return i >= 0 && o >= 0 && i >= o;
}

// Wording students see (kinder than the internal outcome labels)
export const STUDENT_LABEL = {
  'Profile Submitted': 'Profile shared with company', 'Not Shortlisted': 'Not shortlisted', Rejected: 'Not selected', 'No Response': 'Closed', 'No-Show': 'Did not attend', Withdrawn: 'Withdrawn', 'Offer Declined': 'Offer declined',
};

export const DRIVE_TYPES = ['Full-time', 'Internship', 'Internship + PPO', 'Pool campus', 'Off-campus'];
export const DRIVE_STATUS = ['Draft', 'Open', 'Applications closed', 'In progress', 'Completed', 'Cancelled'];
export const PLACEMENT_STATUS = ['Unplaced', 'Placed', 'Opted out', 'Higher studies', 'Debarred'];
export const OFFER_STATUS = ['Offered', 'Accepted', 'Joined', 'Declined', 'Revoked'];
export const ACTIVE_OFFER = ['Offered', 'Accepted', 'Joined'];
