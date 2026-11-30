# Changelog

## 1.1.0
- **Google Form applications**: connect a form to an opportunity with a copy-paste Apps Script; responses become candidates automatically (matched by register number, email or mobile), resubmissions update the same application, late and ineligible responses are flagged, and unmatched ones wait in a per-opportunity form inbox. The script can add the standard questions to the form.
- **Several roles in one opportunity**: one role or ranked preferences; role column, filter, counts, bulk assign and one sheet per role in company exports; offers use the role's name and CTC; students can change their choice until the deadline.
- **Resume per application**: students keep up to six resume versions and pick one (or a one-off link) for each application; the team and exports see the resume actually sent.
- **Check and publish**: a preview of the student view with eligibility count and warnings before anything goes live.
- **Optional email on publish** from the publisher's own Google account (Apps Script web app), plus *Email eligible students* and *Remind those who haven't applied*; daily-limit overflow is kept for *Send the rest now*.
- **New look**: top bar with breadcrumb and batch switcher, grouped sidebar (Work / Students / Setup), cards with icons, initials avatars, coloured round pills, quick-filter cards, opportunity tabs reduced to Candidates / Rounds / Google Form / Details, floating bulk-action bar.
- **Newest first** by default on opportunities, offers, candidates and companies, with a Sort control on each list.
- Share kit, application source (portal / Google Form / team / import) with filter and export column, activity timeline, 24-hour applications card, links that bring signed-out students back to the opportunity after sign-in, version number in the footer.

## 1.0.0 — first public release
- Student master record with academic structure (batch → programme → department → specialisation), filters, bulk actions, Excel / CSV / JSON import and export.
- Opportunities with structured job descriptions, eligibility rules (programme, major/minor, minimum marks, backlogs, UG degree, gender, batch, placed-student policy), selection rounds and custom application questions.
- Candidate tracking: table, board, round-results paste, Google Form response import, company-ready exports. Selected → offer and placed status automatically.
- Offers register, companies with logos, schedule with calendar export, reports, notices, correction requests, data-quality checks, audit log, JSON / Excel backups.
- Student portal: eligibility with reasons, apply with questions, round-by-round timeline, profile editing with locks, correction requests.
- Roles: placement head, placement team, view-only, student. Password and Google sign-in.
- Built to stay within Cloudflare's free plan limits.
