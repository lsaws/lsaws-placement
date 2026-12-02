# LSAWS Placement

**Open-source campus placement records for colleges.** One place for the student master record, every company drive, every selection round and every offer, plus a portal where students apply and follow their progress.

Built for Indian colleges and B-schools. Runs free on **Cloudflare Pages + D1**, deployed from GitHub, no servers to manage. White-label: each college gets its own copy with its own name, logo and colours.

![Opportunity candidates with selection rounds](docs/screenshots/opportunity-candidates.png)

## What it does

**For the placement team**
- **Student master record**: 60+ profile fields (marks, specialisations, experience, preferences, documents), with filters, chosen columns, bulk lock/verify/status, and Excel or JSON import and export.
- **Batches → programmes → departments → specialisations**: the academic structure behind every form, filter and report.
- **Opportunities**: structured job descriptions, eligibility rules and selection rounds.
  - *Several roles in one drive*: when one company hires for Sales, HR and Finance at once, students pick one role or rank several; the team filters, assigns and exports by role, and offers carry that role's CTC.
  - *Eligibility*: programme, major/minor, minimum X / XII / UG / current %, backlogs, UG degree, gender, batch and placed-student policy, with a live list of who qualifies.
  - *Rounds*: LS Forge defaults plus Online Test, GD, PI…, and custom questions per company.
- **Fill from the JD**: paste the company's email or drop the JD files (PDF, Word, several at once) and the opportunity is filled in for you to check: details, pay, apply-by date and time, HR contact, description sections, eligibility rules, and one role per JD. Optional AI wording through Cloudflare Workers AI.
- **Check and publish**: before an opportunity goes live you see it exactly as students will, with how many qualify and warnings for anything missing.
- **Optional email on publish**: tick a box to email the eligible students (and tell the team) from the publisher's own Google account (connected once in *My Google account*). Nothing is sent unless ticked.
- **Google Form applications**: click **Create Google Form** and the complete application form (40+ questions in sections) is made in your Google Drive and connected; or paste the link of a form you already use and it is connected, with its earlier responses brought in; or use a script. Every response lands as a candidate, matched by register number, email or mobile, and fills empty profile fields. The opportunity shows which form is connected, with its links and response count. Unmatched responses wait in a form inbox.
- **Not eligible, at a glance**: every candidate, however added, is checked against the opportunity's rules on the college record, with the reasons, a filter and an export column. Details typed in a form are compared with the record so mismatches stand out.
- **Selection tracking**: change rounds one by one, in bulk, by dragging cards on a board, or by pasting the company's shortlist. Reaching *Selected* records the offer and marks the student placed.
- **Share kit**: a ready WhatsApp / email message for each opportunity with the portal and form links.
- **Exports for companies**: pick the columns they asked for.
- **Imports**: Google Form responses and past drives.
- **Tracking pages**: offers register, companies with logos and HR contacts, schedule (with .ics export), reports for NAAC / NIRF and management, notices, correction requests, data-quality checks.
- **Deadlines to the minute**: “Apply by” takes a date and an optional time (no time means 11:59 pm). Live countdowns turn amber and red as the deadline nears, and an opportunity left open after its deadline offers *Close applications* or *Extend by a day*. Every date and time is India Standard Time on every device.
- **Administration**: roles (placement head, placement team, view-only), audit log, full JSON / Excel backups.
- **My profile** for each team member: name, designation and phone (shown on Team & access), password, sign out, and the email connection.

**For students**
- Sign in with their registered email (password or Google).
- See every opportunity they are eligible for, and the exact reason for the ones they aren't.
- Apply with one click, answering the company's questions, choosing a role when there are several, and picking which resume to send (they can keep several versions).
- Change their role or resume until applications close.
- Follow each round on a timeline, with an "Updated" marker when something changes.
- Edit their own profile while it is unlocked, and request corrections when it is locked.

**For everyone**
- Light, dark or *Match my device* theme, chosen on My profile and remembered on that device.
- A small live India-time clock in the top bar (under the logo for students).
- The portal name (default “<short name> Placement Management Portal”) is set in Settings → Brand or with the `PORTAL_NAME` variable.

| | |
|---|---|
| ![Students](docs/screenshots/students.png) | ![Eligibility rules](docs/screenshots/eligibility-rules.png) |
| ![Board](docs/screenshots/opportunity-board.png) | ![Batches and programmes](docs/screenshots/batches-programmes.png) |
| ![Student view of a job description](docs/screenshots/student-job-description.png) | ![Student applications](docs/screenshots/student-applications.png) |
| ![Check and publish](docs/screenshots/publish-preview.png) | ![Roles in one opportunity](docs/screenshots/roles.png) |
| ![Google Form connected to an opportunity](docs/screenshots/google-form.png) | ![Overview](docs/screenshots/overview.png) |
| ![My profile with theme, password and sign out](docs/screenshots/profile.png) | ![Dark theme](docs/screenshots/dark-theme.png) |
| ![Create the Google Form with one click](docs/screenshots/google-form-create.png) | |

## Get started

You need a free **GitHub** account and a free **Cloudflare** account. No command line, no local installs.

1. Click **Use this template** (top of this page) to create your college's repository.
2. Follow **[docs/DEPLOY.md](docs/DEPLOY.md)**: create a D1 database, connect a Cloudflare Pages project, set the variables (college name, colour, programmes…), create the admin.
3. Optional: import [`demo/LSAWS-demo-data.xlsx`](demo/LSAWS-demo-data.xlsx) (a fictional college) to explore before loading real students.

Setting up a college takes about 30 minutes.

## How it is built

- **Front end**: React 19 + Vite; a single-page app with an app-style layout (top bar with batch switcher, independent scrolling panes, sticky table headers and columns, collapsible sidebar, Ctrl K search).
- **API**: one Cloudflare Pages Function (`functions/api/[[path]].js`) on **D1** (SQLite). The tables create themselves on first use.
- **Free-plan friendly**: every request stays inside Cloudflare's free limits (10 ms CPU, 50 queries). Data loads in parallel pages, and bulk updates and placement-status sync run inside SQLite.
- **Google integrations without API keys**: Google Form intake and email both use small Apps Script snippets that the college copies from the app into its own Google account. The portal stores only a per-connection key and the script's link, never a password.
- **Shared logic**: `shared/` holds the field schema, eligibility engine, academic structure and stage definitions, used by both the server and the browser.
- **Security**:
  - PBKDF2 password hashes, signed HttpOnly session cookie, attempt limiting.
  - Optional Google sign-in, limited to known emails.
  - Roles checked on the server; private ID numbers masked for view-only users.
  - Security headers.

## Using it for your college

You may use, modify and self-host this software free of charge under the [GNU AGPL-3.0](LICENSE). In short: if you run a modified version for other people (for example as a hosted service), you must make your modified source code available to those users under the same licence. Keep the "Source code" link in the footer pointing to your version.

Need it set up, your old spreadsheets and Google Forms migrated, custom features, or hosting and support? **LSAWS** provides these as paid services: contact@lsaws.com.

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Licence and names

Code: **GNU Affero General Public License v3.0**. See [LICENSE](LICENSE).
Copyright © 2026 LimeStone Academic Workspace Services (LSAWS).

"LSAWS", "LimeStone" and the related logos are names of LimeStone Academic Workspace Services. The licence covers the code, not the names. See [TRADEMARKS.md](TRADEMARKS.md).
