# Deploying LSAWS Placement for a college

Step-by-step setup for one college on GitHub + Cloudflare Pages + D1. No command line needed.

**One deployment per college.** Each college gets its own GitHub repository, Pages project and D1 database, so data is fully separated. The college's name, colour and starting programmes come from Cloudflare variables, so the very first screen already shows the right college.

---

## New college checklist (about 30 minutes)

Use a short code for the college throughout, e.g. `seim`.

### 1. Code on GitHub
1. Open **github.com/lsaws/lsaws-placement** → green **Use this template** → **Create a new repository**.
2. Owner: your account or organisation. Name: `seim-placement`. Choose **Private** (recommended for a college's own copy) → **Create repository**.

   *(Alternative without the template button: download the latest release zip, create an empty repository, then **uploading an existing file** and drag in everything inside the unzipped folder.)*

### 2. Database
dash.cloudflare.com → **Storage & Databases** → **D1 SQL Database** → **Create database** → name `seim-placement-db` → **Create**.

> The free plan limits how many D1 databases one Cloudflare account can hold. Check the current number before putting many colleges on one account; a separate Cloudflare account per college also keeps ownership and billing clean.

### 3. Pages project
**Workers & Pages** → **Create** → **Pages** → **Connect to Git** → pick `lsaws/seim-placement` → **Begin setup**:
- Project name: `seim-placement` · Production branch: `main` · Framework preset: **React (Vite)** · Build command: `npm run build` · Build output directory: `dist`
- **Environment variables** → add `NODE_VERSION` = `22`
- **Save and Deploy**.

### 4. Bindings and variables
Pages project → **Settings**.

**Bindings** → **Add** → **D1 database** → Variable name `DB` → Database `seim-placement-db` → **Save**.

**Variables and Secrets** → **Add** (Production):

| Name | Type | Example | Purpose |
|---|---|---|---|
| `SESSION_SECRET` | **Secret** | 40+ random characters | Signs sign-in sessions. Different for every college. |
| `SETUP_KEY` | **Secret** | `SEIM-setup-2026!` | Needed once to create the first admin. |
| `ADMIN_EMAILS` | Text | `placements@seim.edu.in` | Who may become admin (comma separated). |
| `NODE_VERSION` | Text | `22` | Build setting. |
| `ORG_NAME` | Text | `Sri Example Institute of Management` | Full college name. |
| `ORG_SHORT` | Text | `SEIM` | Short name for the sidebar and browser tab. |
| `PORTAL_NAME` | Text | `SEIM Placement Management Portal` | Optional. Browser tab, sign-in page and emails. Defaults to "<ORG_SHORT> Placement Management Portal". |
| `ORG_UNIT` | Text | `Training & Placement Cell` | Optional. Defaults to "Placement Cell". |
| `BRAND_COLOR` | Text | `#0B6E4F` (or `0B6E4F`) | Optional. Buttons and sign-in panel. |
| `CURRENT_BATCH` | Text | `2025-27` | Optional. Starting batch. |
| `PROGRAMMES` | Text | `MBA, BBA, B.Com` | Optional. Programmes in that batch, with suggested specialisations. |
| `LOGO_URL` | Text | `https://…/logo.png` | Optional. Logo link from the college website. |
| `ICON_URL` | Text | `https://…/favicon.png` | Optional. Square icon. |
| `LOGIN_IMAGE_URL` | Text | `https://…/campus.jpg` | Optional. Campus photo on the sign-in page. |
| `ORG_ADDRESS` | Text | `Hosur Road, Bengaluru` | Optional. Shown on the sign-in page. |
| `ORG_WEBSITE` | Text | `https://www.seim.edu.in` | Optional. |
| `CONTACT_EMAIL` | Text | `placements@seim.edu.in` | Optional. Shown to students. |
| `SOURCE_URL` | Text | `https://github.com/you/your-fork` | Optional. The "Source code" link in the footer. If you change the code, point it at your copy (AGPL-3.0 requires users to be able to get the source). |
| `GOOGLE_CLIENT_ID` | Text | `…apps.googleusercontent.com` | Optional. Enables "Continue with Google" (step 8). |

These are only the starting values. Anything the admin later saves in **Settings & data → Branding** or **Batches & programmes** is stored in the database and wins.

### 5. Redeploy
**Deployments** → latest → **⋯** → **Retry deployment** → wait for **Success**.

### 6. Create the admin
Open the site → **Set up admin** tab → setup key, name, an `ADMIN_EMAILS` address, password → **Create admin and sign in**. The tab disappears once an admin exists.

### 7. Set up the college
1. **Batches & programmes**: check the batch, programmes, departments / sections and specialisations → **Save structure**.
2. **Settings & data → Branding**: upload the logo, icon and a campus photo (uploading is more reliable than links), check the colour → **Save branding**.
3. **Settings & data → Student portal**: which profile fields students may edit; rules for applying and placed students.
4. **Students → Import**: the student master data (Excel, CSV or JSON; column names are matched automatically — download the template if starting from scratch). Then **Batches & programmes → Fill in from student data** to pick up anything new.
5. Past drives, if any: **Settings & data → Data & import → Import a placement workbook** (sheets Students / Companies / Drives / Applications / Offers; template on the same page).
6. **Companies**: upload logos. **Team & access**: add the placement team (Placement team) and management (View only).

### 8. Google sign-in (optional)
console.cloud.google.com → **APIs & Services** → **Credentials** → OAuth client (Web application) → **Authorized JavaScript origins** → add the college site address (`https://seim-placement.pages.dev`, no slash at the end) → **Save**. One OAuth client can serve every college: just add each site's address. Put the Client ID in `GOOGLE_CLIENT_ID` and redeploy.

### 9. Custom domain (optional)
Pages project → **Custom domains** → e.g. `placements.seim.edu.in` or `seim.lsaws.com`. Add it to Google's origins too.

---

## How students get in
Share the link with: *Open the link → **First-time student** → your registered email, university register number and mobile number → choose a password.* All three must match the master record. Forgot password: Students → the student → **⋯** → **Reset password** gives a one-time temporary password.

## Finding your way around
- **Batch selector** (top bar, right) scopes Students, Opportunities, Overview and Reports to one batch, or all batches.
- **Search** (`Ctrl K` / `⌘ K`) jumps to any student, opportunity, company or page. The sidebar collapses with its edge handle or the `[` key.
- **Export** on every list gives **Excel** or **JSON**; **Import** accepts **Excel, CSV or JSON**.

## Daily work
- **New opportunity**: details → **Job description** (skills, about the company, responsibilities, who should apply, pay & perks, timings, documents, reporting; formatting toolbar, Tidy paste, Preview) → **Eligibility** (programme, major/minor, minimum X / XII / UG / current-programme %, backlogs, UG degree, gender, batch, placed-student rule; live eligible list) → **Selection rounds** (LS Forge defaults, templates, round library) → **Roles** (optional: several positions in one drive; students choose one or rank several) → **Application questions** → **Publish to students**, which first shows **Check and publish**: the student view, how many qualify, warnings, and optional email boxes (unticked by default).
- **Email students (optional)**: each team member connects their own Google account once in **Settings & data → My email** (copy the script → script.google.com → run *authorize* → Deploy as *Web app*, Execute as *Me*, access *Anyone* → paste the /exec link → Connect, which sends a test email). College Google accounts send to about 1,500 people a day; any over the limit wait behind a *Send the rest now* button. If *Anyone* isn't offered, the college's Google admin has blocked public web apps.
- **Google Form applications**: opportunity → **Google Form** tab → **Set up a Google Form** → copy the script → in the form, ⋮ → Apps Script → paste → run *setUp* → allow. setUp adds register number, name, mobile, an optional resume link and (with roles) the role question, and turns on verified email collection. Responses arrive by themselves; unmatched ones wait in the form inbox.
- **Share**: the opportunity's **Share** button builds a WhatsApp / email message with the portal and form links.
- **After each round**: opportunity → **Update round results** → paste the company's list (register numbers, emails, mobiles or names) → choose the round → optionally close out everyone else at the previous round.
- **Selected = offer**: reaching *Selected* records an offer and marks the student Placed. Add CTC, joining date and offer letter in **Offers**.
- **Company wants profiles**: **Add candidates** → **Export for company** (choose columns; Excel or JSON).
- **Locking**: one student, many (Students → tick → Lock) or everyone (Settings → Student portal). Locked students send correction requests.
- **Schedule**: all deadlines, drive days and rounds; export to Excel, JSON or calendar (.ics).
- **Data quality**: duplicates, missing contacts / resumes / marks, records outside the structure, students who never signed in.
- **Backups**: Settings & data → Data & import → **Full backup (.json)** weekly (restores exactly) and **Full backup (Excel)** (readable; re-importable as a workbook).

## Roles
| Role | Can |
|---|---|
| Placement head (admin) | Everything, plus batch structure, team access, settings, deletes, backups, audit log |
| Placement team (officer) | Students, opportunities, rounds, offers, companies, notices, imports and exports |
| View only (viewer) | See everything except private ID numbers (masked) |
| Student | Own profile, eligible opportunities, own applications and offers |

## Updating a college to a newer version
Compare the college's repository with the latest release ([CHANGELOG](../CHANGELOG.md) lists what changed), upload the changed files at the same paths and commit; Cloudflare rebuilds automatically. Data, settings and variables are untouched.

## Try it with demo data
`demo/LSAWS-demo-data.xlsx` holds a fictional college (120 students, 6 companies, 6 opportunities, 272 applications). Import it with **Settings & data → Data & import → Import a placement workbook** after creating the admin.

## Project layout
```
functions/api/[[path]].js   API: auth, staff, student portal, paged data loading
functions/_lib/             sessions & crypto, settings defaults (from variables), offers / placement sync
shared/                     field schema, academic structure, eligibility engine, stages (server + browser)
src/                        React app: auth/, staff/, student/, components/, lib/
public/                     _redirects (app routing), _headers (security headers), favicon
functions/_lib/intake.js    Google Form responses → candidates / form inbox
functions/_lib/mail.js      optional opportunity emails through the publisher's own Apps Script
```
Sign-in: PBKDF2 password hashes, signed HttpOnly session cookie (14 days), optional Google sign-in, attempt limiting on sign-in and activation.
