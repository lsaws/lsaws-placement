# Changelog

## 1.2.0
- **India-time engine** (`shared/time.js`) used by both the server and the screens. Fixes Excel dates importing one day early, “days left” rounding the wrong way, and times shifting on devices set to another time zone.
- **Deadline with a time**: “Apply by” accepts an optional time (stored as `YYYY-MM-DDTHH:mm`, IST); date-only deadlines close at 11:59 pm. Live countdown chips, a banner with *Close applications* / *Extend by a day* when an open opportunity is past its deadline, timed calendar (.ics) events, readable deadlines in Excel exports.
- Publishing or emailing is blocked while the deadline has passed. Late Google Form responses are judged by the student's submission time.
- **Portal name** setting (`PORTAL_NAME` variable or Settings → Brand), used in the browser tab, sign-in page, sidebar and emails. Default: “<short name> Placement Management Portal”.
- **My profile** for the placement team (name, designation, phone; designation shown on Team & access). Password and *Sign out* move from the sidebar to My profile for staff and students; the sidebar keeps a small name chip.
- **Themes**: Light, Dark or Match my device, per device, applied before first paint.
- **Live IST clock** in the top bar, the student sidebar and the phone header.
- Labels: “Current %” in place of “PG” in candidate tables and the student apply note.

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
