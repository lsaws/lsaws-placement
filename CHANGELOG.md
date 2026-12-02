# Changelog

## 1.5.0
- **Google Form questions both ways**: connecting an existing form adds the opportunity's questions (and role, register number, name, mobile) to it if missing; the form's own extra questions are added to the opportunity (marked "from the Google Form"), so portal applicants answer them too. Similar wording is recognised (`sameQuestion`).
- **Update the form**: after roles or questions change, the Google Form tab shows the form is out of step (`formSig`) and offers *Update the form* for forms created or connected through the account script, now version 4 (`syncForm`). Script-connected forms: paste the script again and run setUp (the script now carries the opportunity's questions).
- **Company export**: answer columns chosen one by one in three groups (opportunity questions with portal and form answers merged, other form questions, details typed in the form).

## 1.4.0
- **Fill an opportunity from the JD**: *Opportunities → From a JD*, or *Fill from JD* in the editor. Paste the company's email and/or drop PDF, Word (.docx) or text files (several at once). The built-in reader (`shared/jdparse.js`, no network) finds company, role, type, location, work mode, CTC, pay text, stipend, bond, apply-by date and time, drive date and mode, openings, HR contact, selection process, the description sections, skills and eligibility (programmes, specialisations, batch, X/XII/UG/PG %, backlogs, gender); several JDs become roles, with pay matched from a salary email. The college's own forward/signature is ignored. A review screen with tick boxes; nothing typed is replaced unless ticked.
- **Optional AI reading** through Cloudflare Workers AI (binding `AI`, Llama 3.3 70B, JSON schema output), merged with the built-in reader; falls back quietly when the binding is missing or the free daily allowance is used up.
- PDF (`pdfjs-dist`) and Word (`fflate`) readers load only when a file is dropped.

## 1.3.1
- **Connect a Google Form you already use**: opportunity → Google Form → *Connect a form you already have*, paste the form's editor link. New responses arrive by themselves, earlier responses are brought in (in the background, a few minutes at a time), and missing register number / name / mobile / role questions can be added. Works through the account script, now version 3 (`connectForm`, `runBackfill`); older connections are told how to update.
- One form feeds one opportunity: connecting it elsewhere asks first, then switches the old connection off and records where it went. *Connect a different form…* in the form card's menu.
- The student (`/d/e/…`) link and forms the account cannot open are refused with a clear message.

## 1.3.0
- **Eligibility on every candidate**: candidates from the portal, a Google Form, the team or an import are checked live against the opportunity's rules on the college record. *Not eligible* chip with reasons, a banner with the count and **Show them**, a *Meets the rules / Not eligible* filter, and an *Eligibility* column in company exports.
- **Form answers kept apart from the record**: the candidate window separates the opportunity's answers from *details the student typed in the form*, compared with the college record (close vs real conflicts). Exports use the record unless the typed details are ticked. Header matching now recognises "Graduation (UG) Percentage", "Class X %", "XII %" and similar.
- **Profile filling**: a form response fills only empty profile fields; nothing the college entered is overwritten.
- **Complete default Google Form** (`shared/formspec.js`): 40+ questions in sections (identity and programme, contact, X/XII, graduation and current programme, experience, the opportunity's roles and questions, resume and declaration); programmes and specialisations come from Batches & programmes.
- **One-click form creation**: the Google account script (version 2; *Settings & data → My Google account*, previously *My email*) can now create the form in the member's Drive, connect it and keep it connected when the key changes. Version 1 connections are told how to update.
- Copy-paste script gains **createForm** (new, complete form) next to **setUp** (existing form).
- **Connected form shown** on the opportunity header, the Google Form tab (title, student and edit links, creator, responses, inbox, last response) and the opportunities list.
- UI fixes: candidates toolbar, round filter only when useful, facts grid, round-schedule rows, stray separators, phone layout of the opportunity page, dark-mode initials.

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
