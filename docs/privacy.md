# Privacy notes (Phase 2b)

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

## Who counts, and why (fake accounts)

Sign-up is open, so anyone could create many accounts and push a small group past `K_MIN`. To stop that, only **counted** people enter any statistic, ranking, roles list, cohort, Path Twins candidate set or evaluation.

- A person is *base-trusted* if they were pre-loaded by the department (`origin` is `seed` or `import`), or if staff verified them. Self-service profiles start untrusted.
- A person is *counted* if they are base-trusted, or have an active (not withdrawn) vouch from a base-trusted person. It is one level deep: a vouch from someone who is themselves only vouched does not count.
- An uncounted profile still works for its owner (timeline, export, erase); it just contributes to nothing and is never listed.

## Vouching

- A vouch link is created only by the person asking to be vouched for (`/me`, "Create a vouch link"). The token is `secrets.token_urlsafe(32)`, only its SHA-256 hash is stored, it expires after 7 days and works once. At most 3 unused, unexpired links per person.
- The voucher must be signed in, base-trusted, in the same branch, within one batch year, not the same person, and may have at most 10 active vouches. Opening the link shows the person's display name, branch and batch so the voucher knows who they are vouching for.
- A voucher can withdraw a vouch at any time ("Vouches you've given"); the vouchee stops counting unless another base-trusted vouch remains.
- The link carries its token in the URL fragment (`/vouch#token=...`), like sign-in links.

## Claims

Pre-loaded (seed/import) profiles exist before their owner signs up. Staff (and only staff) can create a claim link for a pre-loaded person who is not yet owned by any account (`/staff`, "Create claim link"); it expires after 14 days and works once, with the same hashing and fragment rules as vouch links. The claiming account must not already have a profile, must tick the required storage consent and "I am 18 or older", and chooses visibility; the public-listing consent is needed only to be shown by name. On claiming, the consents and the 18+ attestation time are recorded on the claiming account, exactly as for a self-service profile.

## What staff can see

Staff accounts (`AccountRole.staff`, granted at first sign-in to emails listed in `ADMIN_EMAILS`) can list profiles and see, for self-service profiles, the email and display name. This is needed to review pending profiles and judge whether someone is real (for example, matching an email to a known batchmate) before verifying them. Pre-loaded people who have not claimed their record have no email shown; once a pre-loaded person claims it, their account email is shown to staff like any other member's. Staff can also verify or unverify a profile, issue claim links, and moderate explainers (below). Staff endpoints answer 403 to everyone else.

## Role explainers

Counted members can write a short "A day as a ..." note (80 to 1500 characters) about a role in which they hold a job event. Notes start as `pending`; only staff can publish or reject them, and only published notes are visible on the role page. A member can have one non-rejected note per role and can delete their own at any time. The author is shown as their display name only if they are `public_campus` with the listing consent; otherwise as "A {batch_year} graduate". That label narrows the author to the people of that batch who hold the role, so anyone who already knows who held a role in a given year could work out who wrote it. Because of this, when a role has fewer than 5 counted people (the pathway is suppressed), only notes from public profiles are shown; notes from anonymous members appear only once the role has at least 5. Staff see the author's name, batch and email while reviewing. Erasing your account deletes your explainers, vouches given and received, and any unused links for your profile.

## Email (SMTP)

With `EMAIL_BACKEND=smtp`, sign-in links are sent through your provider using `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` and `SMTP_STARTTLS` (true). The API refuses to start if `SMTP_HOST` or `SMTP_FROM` is missing. The provider therefore sees the recipient address and the link. Failed sends are logged with the error type and the recipient's domain only, never the address or link.

## Kannada and other scripts

Free text such as role, company and course names may be written in Kannada or any script. Vocabulary keys are built with NFKC normalisation and case-folding, keeping letters, combining marks and digits from any script, so distinct Kannada names do not collapse into one entry and are not mistaken for each other. This is about matching names only; the interface itself is in English.

## Offline use (service worker)

The installable app shell registers a service worker (production builds only). It caches only the public shell: the home page and `/offline` (both fetched without cookies, so they are the signed-out render), `/_next/static/*` assets and `/icons/*`. It never caches `/api/*`, `/me`, `/staff`, `/vouch` or `/claim`, so no profile, timeline, email, token or staff data is stored by it. Offline navigations fall back to a plain "You're offline" page.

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

- Choose an email provider and set the SMTP credentials (`EMAIL_BACKEND=smtp`, see "Email (SMTP)"). Dev uses the `console` or `file` email backend.
- Set a production `SECRET_KEY`. The dev default is insecure and logs a warning.
- Set `COOKIE_SECURE=true` (HTTPS only cookies).
- Set `ALLOWED_ORIGINS` to the real site origin. State-changing requests that carry a session cookie, and all requests to /api/me…, must come from an allowed origin; others are rejected.
- Add rate limiting. Only one sign-in link per email per 60 seconds is enforced today.
- Add a staff audit log recording who verified or unverified a profile, issued a claim link, or published or rejected an explainer, and when.
- Define an identity-check procedure that staff follow before issuing a claim link (a claim link hands a pre-loaded record to whoever holds it).
- Add staff search and pagination to `/staff` before any bulk import; the lists are unpaginated today.
- Staff must review pending profiles. Until staff verify them or a batchmate vouches, self-service profiles are not counted, so someone has to watch `/staff` (Pending) and set `ADMIN_EMAILS`.
- Decide an age verification policy beyond self-attestation.
- Purge expired login tokens and used or expired vouch and claim links on a schedule.
- Add server-side session revocation (sessions are signed cookies only today).
- Refuse to start with the default `SECRET_KEY`.

## Known limitations

- Migration 0004 marks every row that exists at upgrade time as `seed`. That is fine for the demo, but a database that already holds real self-service profiles would need a different backfill.
- Names are matched exactly after normalisation. Names that use look-alike characters from other scripts (for example a Cyrillic letter in place of a Latin one) create separate, duplicate entities; keep this in mind for imports.
- Repeated or varied queries can in principle be intersected to learn about small groups. K = 5 is applied per answer, not across a user's whole query history.
