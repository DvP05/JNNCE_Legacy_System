# Privacy notes (Phase 2a)

Policy version: `2026-11-v1` (stored with every consent row).

## What is stored, and why

| Data | Purpose |
| --- | --- |
| Account email, role, last sign-in time, the time you confirmed you are 18 or older | Sign-in by emailed link; identifying your own profile |
| Sign-in tokens (SHA-256 hash only, 15 minute expiry, single use) | Passwordless sign-in. Deleted on erasure. |
| Profile: display name, batch year, branch, visibility | Showing your path to juniors (`profile_storage`) |
| Timeline events: courses, projects, internships, jobs, honors, certifications, studies, outcomes; semester, dates, channel, skills | Pathway statistics and Path Twins |
| Consent ledger: purpose, policy version, granted and withdrawn times | Proof of what you agreed to |

Consent purposes are exactly `profile_storage` (required for any profile) and `public_campus_listing` (required to be shown by name). Visibility is `public_campus` (named) or `aggregate_only` (counted anonymously, never named). Turning the listing off withdraws that consent and sets visibility to `aggregate_only`.

## k-anonymity rules (`K_MIN = 5`)

Counts are distinct people, never events.

- The roles list shows a role only if at least 5 people hold it or at least one holder is `public_campus`. A role held by fewer than 5 people, all `aggregate_only`, is absent from the list and its pathway returns 404, so a unique job title cannot identify anyone. When it is listed with fewer than 5 people, the people count is `null`.
- A pathway cohort size is withheld (`null`) when fewer than 5 people are in it.
- Pattern rows (courses, skills, companies, channels) are shown only if at least 5 people share them. Withheld rows are counted in `hidden_rows` for that list.
- Path Twin cards only show `public_campus` people. `aggregate_only` people are never returned as a twin.
- The outcome distribution is computed over the 20 most similar people (all visibilities). Outcome labels shared by fewer than 5 people are folded into one "Other paths" entry, which is shown only if its total is at least 5 (otherwise omitted), so a unique free-text outcome never appears. The distribution is suppressed when that neighbourhood has fewer than 5 people. It is also suppressed when the people in the neighbourhood who are not shown as twin cards number between 1 and 4, because the hidden remainder could be deduced from the cards.

## Age attestation

Creating a profile requires ticking "I am 18 or older" (`confirm_adult`, rejected with 422 if missing or false). The time is stored on the account as `adult_attested_at` and included in your export. This is self-attestation only.

## Sign-in links

The emailed link carries the token in the URL fragment (`/auth/verify#token=...`), so it is not sent to servers, proxies, access logs or Referer headers. The page reads the fragment in the browser, then removes it from the address bar. The preview step is `POST /api/auth/preview` with the token in the JSON body, never in a query string.

## Export and erase

Both are on the "My profile" page (`/me`) under "Your data".

- Export: "Download my data" downloads a JSON file (`GET /api/me/export`) with your account (email, role, created, last sign-in, 18+ attestation time), profile, timeline and consents.
- Erase: "Delete my profile and data", then type your email to confirm (`DELETE /api/me`). This deletes the account, profile, events, skills links and sign-in tokens. Consent rows are kept but detached from you (anonymised), with the withdrawal time set.
- Vocabulary entities you created (for example a new company or course name) are shared and are kept after erasure; they are not linked to you any more.

## Before any deployment

- Configure a real email provider (SMTP or API). Dev uses the `console` or `file` email backend.
- Set a production `SECRET_KEY`. The dev default is insecure and logs a warning.
- Set `COOKIE_SECURE=true` (HTTPS only cookies).
- Set `ALLOWED_ORIGINS` to the real site origin. State-changing requests that carry a session cookie, and all requests to /api/me…, must come from an allowed origin; others are rejected.
- Add rate limiting. Only one sign-in link per email per 60 seconds is enforced today.
- Restrict sign-in to college email domains, or count only vouched or claimed profiles toward K. With open sign-up, fake accounts can defeat K = 5.
- Decide an age verification policy beyond self-attestation.
- Purge expired login tokens on a schedule.
- Add server-side session revocation (sessions are signed cookies only today).
- Refuse to start with the default `SECRET_KEY`.

## Known limitations

- Repeated or varied queries can in principle be intersected to learn about small groups. K = 5 is applied per answer, not across a user's whole query history.
- Names of courses, companies, roles and so on must contain Latin letters or digits. Names made only of other scripts or symbols are rejected, because they cannot be normalised to a vocabulary key. Kannada-only names are not supported yet.
