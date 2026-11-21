# Security policy

This software holds students' personal data, so we take security reports seriously.

## Reporting a vulnerability
**Please do not open a public issue.** Email **contact@lsaws.com** with the subject "Security: LSAWS Placement", including:
- what the problem is and where (file, page or API route),
- steps to reproduce,
- what an attacker could do with it.

Use the GitHub **Report a vulnerability** button on the Security tab if you prefer. We aim to reply within 5 working days and will credit you in the release notes if you wish.

## Supported versions
Security fixes go into the latest release. Colleges running their own copy should update by applying the changed files from the release (see docs/DEPLOY.md).

## For colleges running a copy
- Use a long random `SESSION_SECRET` and a separate `SETUP_KEY` for every college; never reuse them.
- Keep your repository **private** if you add anything college-specific to it, and never commit student spreadsheets.
- Download a full backup regularly (Settings & data → Data & import).
- Give view-only access to people who only need to look.
