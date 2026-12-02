# Contributing

Thanks for helping. Placement officers, students and developers are all welcome.

## Reporting a bug
Open an issue with the **Bug report** template. Include what you did, what you expected, what happened, and your browser. **Never paste real student data** (names, phone numbers, emails, Aadhaar/PAN) in an issue or screenshot: use the demo data or blur it.

## Suggesting a feature
Open an issue with the **Feature request** template. Describe the placement-cell problem first, then your idea. Real workflows (how your college runs drives today) help most.

## Working on the code
1. Fork the repository and create a branch.
2. Install and build: `npm install` then `npm run build`.
3. To run it locally with the API and a local database you need Cloudflare's `wrangler`:
   `npx wrangler pages dev dist` with a `wrangler.toml` made from `wrangler.example.toml` and a `.dev.vars` file holding `SESSION_SECRET`, `SETUP_KEY` and `ADMIN_EMAILS`. Load `demo/LSAWS-demo-data.xlsx` to get realistic, fictional data.
   To test emails without Google, add `MAIL_ALLOW_LOCAL=1` to `.dev.vars`: *My Google account* then accepts an `http://127.0.0.1:<port>/` link, so you can point it at a small local stand-in that answers like the Apps Script. Never set this variable on a real deployment.
4. Keep changes focused; one topic per pull request.
5. Open a pull request using the template, with screenshots for UI changes.

## Ground rules for changes
- **Stay inside the Cloudflare free plan.** Each request must stay well under 10 ms of CPU and 50 database queries. Don't parse or re-serialise whole tables in the Worker; let SQLite build JSON, read only the columns you need, and batch writes.
- **Shared rules live in `shared/`** (fields, eligibility, stages, structure) so the server and the browser agree.
- **Server checks permissions.** Never rely on hiding a button.
- **Plain, helpful wording** in the interface, written for placement officers and students, in sentence case.
- No real personal data in code, tests, fixtures, docs or screenshots.

By contributing you agree that your contribution is licensed under the project's licence (GNU AGPL-3.0).

## Code of conduct
This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind and constructive.
