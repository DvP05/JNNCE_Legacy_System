# Privacy notes (Phase 2a)

Policy version: `2026-11-v1` (stored with every consent row).

## What is stored, and why

| Data | Purpose |
| --- | --- |
| Account email, role, last sign-in time | Sign-in by emailed link; identifying your own profile |
| Sign-in tokens (SHA-256 hash only, 15 minute expiry, single use) | Passwordless sign-in. Deleted on erasure. |
| Profile: display name, batch year, branch, visibility | Showing your path to juniors (`profile_storage`) |
| Timeline events: courses, projects, internships, jobs, honors, certifications, studies, outcomes; semester, dates, channel, skills | Pathway statistics and Path Twins |
| Consent ledger: purpose, policy version, granted and withdrawn times | Proof of what you agreed to |

Consent purposes are exactly `profile_storage` (required for any profile) and `public_campus_listing` (required to be shown by name). Visibility is `public_campus` (named) or `aggregate_only` (counted anonymously, never named). Turning the listing off withdraws that consent and sets visibility to `aggregate_only`.

## k-anonymity rules (`K_MIN = 5`)

Counts are distinct people, never events.

- A pathway cohort size is withheld (`null`) when fewer than 5 people are in it.
- Pattern rows (courses, skills, companies, channels) are shown only if at least 5 people share them. Withheld rows are counted in `hidden_rows` for that list.
- Path Twin cards only show `public_campus` people. `aggregate_only` people are never returned as a twin.
- The outcome distribution is computed over the 20 most similar people (all visibilities) and is suppressed when that neighbourhood has fewer than 5 people. It is also suppressed when the people in the neighbourhood who are not shown as twin cards number between 1 and 4, because the hidden remainder could be deduced from the cards.

## Export and erase

Both are on the "My profile" page (`/me`) under "Your data".

- Export: "Download my data" downloads a JSON file (`GET /api/me/export`) with your account, profile, timeline and consents.
- Erase: "Delete my profile and data", then type your email to confirm (`DELETE /api/me`). This deletes the account, profile, events, skills links and sign-in tokens. Consent rows are kept but detached from you (anonymised), with the withdrawal time set.
- Vocabulary entities you created (for example a new company or course name) are shared and are kept after erasure; they are not linked to you any more.

## Before any deployment

- Configure a real email provider (SMTP or API). Dev uses the `console` or `file` email backend.
- Set a production `SECRET_KEY`. The dev default is insecure and logs a warning.
- Set `COOKIE_SECURE=true` (HTTPS only cookies).
- Set `ALLOWED_ORIGINS` to the real site origin. State-changing requests from other origins are rejected.
- Add rate limiting. Only one sign-in link per email per 60 seconds is enforced today.

## Known limitation

Names of courses, companies, roles and so on must contain Latin letters or digits. Names made only of other scripts or symbols are rejected, because they cannot be normalised to a vocabulary key.
