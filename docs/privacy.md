# Privacy notes (Phase 3)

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

## Safe vocabulary (Phase 3)

Every name the public pages show (roles, courses, skills, companies, project areas) comes from the branch's *safe vocabulary*, `privacy.safe_entities(branch_id)`. An entity is safe for non-staff only if at least 5 counted people in that branch reference it (as the event's entity, its organisation, or a skill on it), or it is a role with at least one counted `public_campus` holder in that branch. A course or company that only one or two people typed never appears anywhere, not even as a search suggestion.

## River of Paths (`/roles`, `/roles/[role]`)

Each counted graduate contributes one path of three stages: (1) the project area of their earliest project in semester 6 or earlier, else "No project yet"; (2) the company segment of their earliest internship, else "No internship" ("Unlisted company" when the company has no segment); (3) their earliest outcome (role name, "Higher studies" or "Other paths").

- A stage value shared by fewer than 5 people is folded into "Other" at that stage.
- A link (people who went from one value to the next) is shown only if at least 5 people share it. While any link is below 5, values are coarsened first: the smallest non-"Other" value touching a small link is folded into "Other" and everything is recounted. Only when the remaining small links all involve "Other" are people removed: everyone whose path uses a withheld link is dropped, and the counts are recomputed until every link has at least 5 (`hidden_links` says how many were withheld).
- Flow is conserved: the people into a value equal the people out of it, and equal the value's own count. `total_people` is the number of people *retained*; it is withheld when below 5.
- The removed count and the branch's raw counted-graduate population are never published anywhere (not on the River, the landing page or any header), because population − retained would reveal a group smaller than 5.

## Legacy Constellation (`/explore`)

- Nodes are safe-vocabulary roles, courses, skills, companies and project areas that at least 5 counted people share.
- A line (edge) joins two nodes only if at least 5 counted people had both. Edges below 5 are withheld; `hidden_edges` reports only how many, as an integer, never which.
- At most 120 nodes and 360 edges are drawn (nodes are capped first; ties broken by name).
- Counts are cached in-process for up to 60 seconds, so a person who was erased or no longer counts can remain in Constellation counts for up to 60 s.

## Search (header box, `/search`, form suggestions)

Search (`GET /api/search`) only matches the safe vocabulary above, so it never reveals a name fewer than 5 counted people used. Each hit shows a people count when it is at least 5; below that it reads "fewer than 5" (the API sends `null`). Names are never matched against people, emails or free-text notes.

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

## Department-supplied data (pilot)

The department can load its own graduates' records (CSE (Data Science) only in the pilot) so that students see real paths without waiting for each graduate to sign up. This is the purpose; nothing else is done with the data.

- **USN and email are staff-only.** They are kept in a separate table, shown only to staff, and never appear in any public or member response (including claim previews, `/api/me` and search). They are deleted when the person is erased.
- **Imported people are aggregate-only.** They count only in anonymous totals and are never named, until they claim the record and choose to show their name (`public_campus`). Their events are marked staff-verified.
- **Claim identity checks.** A link emailed to the person works at once only if the account email matches the one on file; otherwise, and always for shared (WhatsApp) links, the claim waits for staff approval. A shared link also needs the correct USN. A wrong USN is refused without revealing anything about the record, and after 5 wrong USNs for one person all live shared links for them stop working. While a claim waits, the record stays aggregate-only and cannot be made public or edited.
- **Erase for people who never claimed.** Staff can erase an unclaimed person (name, USN, email, timeline, invites, links). The USN is stored only as an HMAC-SHA256 keyed with the server secret, in a suppression list, so a re-import skips the person; the USN itself is not kept. Staff cannot erase a person who has an account (a claim waiting counts); that person erases themselves, or staff reject the claim first.
- **Invites** are plain-text emails with a one-time link, with no tracking pixels and no click tracking. Send failures are recorded against the invite; there is no bounce processing.
- **Analytics are counts only.** Per-day counts of path and twins requests, and the last-seen day on an account (updated at most once a day). No user IDs, IP addresses or cookies are stored for analytics.
- **Where the data lives.** On the JNNCE college server, run by the college, with nightly backups kept for 14 days (see `deploy/RESTORE.md`).
- **Erasure and backups.** An erased person's data is removed from the live database at once, but can remain in nightly backups for up to 14 days, plus in any off-site copies the college makes of those backups. If a backup is restored, staff repeat the erasures made since that backup (from an off-system log of erase requests: date, name, who handled it).
- **Server secret.** The key that protects the erased-USN suppression list is the server's `SECRET_KEY`; it must never change after go-live and is backed up securely with the backups.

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

## Proctor sharing (Phase 5)

Current students can pick a target role, see the "Gap Radar" (what seniors who reached that role had along the way), keep a personal roadmap, and choose to share it with their proctor. Proctors are the faculty mentors named on the department's proctor sheet.

- **Off by default, and withdrawable at once.** Nothing is shared until the student turns on "Share with my proctor" on `/me`. The choice is stored in the consent ledger as the purpose `proctor_sharing`. Turning it off withdraws that consent, and the proctor's views stop showing the student from their next request: an open detail page stops showing them the next time it loads or the proctor acts on it (it then reads "This student has stopped sharing.").
- **What a proctor sees about a student who shares:** the student's account display name next to the name on the sheet, the target role, the top 3 gaps (leaving out anything already in the roadmap), the roadmap with its status and notes, how many steps are done out of the total, and "Last updated their path". The gap rows come from the role page's own lists, so they never show a number or percentage the role page does not (K = 5 applies as everywhere else). Gaps are shown as "x% of seniors who became ... had ...", never as a score or grade for the student.
- **"Last updated their path" is not login tracking.** It is the date the student last changed their target or roadmap, and it is only shown while they are sharing. It does not record when they signed in, how often, or what they looked at; the sharing consent covers it.
- **A mentee who does not share** appears to the proctor only as the name and batch the department put on the sheet, with "Not shared yet". The proctor learns nothing else about them, not even whether they have an account.
- **The only thing a proctor can write is "Mark as discussed"** (today's date), and "Not my mentee" to detach a student who is not theirs. There is no messaging, tasks or editing of a student's path.
- **USNs are staff-only data.**
  - The USN a student types (or the one the department already holds from the graduate import) is used only to match them to a row on the proctor sheet. It is never shown to other students, on any public page, in `/api/me`, or on the proctor's screens; the student is not shown it back either.
  - A typed USN cannot equal a USN already linked to another person in the branch ("This USN is already linked; ask your department."), so one student cannot take another's place.
  - A typed USN is kept only while the student shares: turning sharing off deletes it (a USN the department holds is kept), and sharing again asks for it again. While sharing, the student can replace it with "Change USN".
  - A student who is matched to the wrong proctor can be removed by that proctor with "Not my mentee". That records a block that a re-import of the sheet does not clear; staff can clear it from the Proctors section.
  - `proctor_mentee.usn` is stored in plain text, like the contact USN. It is staff-only data: the proctor's own screens and API responses do not include it.
- **Who can be a proctor.** Access is by the email on the proctor sheet; there is no extra account role. Anyone else, and any non-matching account, gets "not found". Staff can look at what any proctor sees (shared data only, read-only, cannot mark discussions).
- **Staff counts** are numbers only: proctors, mentees, matched students, students with a target, students sharing, and discussions in the last 30 days.
- **Export** (`/me` "Download my data") includes the target role, the roadmap and whether a USN is linked.
- **Erasure removes everything.** "Delete my profile and data" deletes the student's target, roadmap steps, typed USN and blocks. If the department holds a USN for the student, any proctor-sheet row with that USN is deleted and the USN goes onto the erased-USN suppression list (the same keyed list as Phase 4), so importing the sheet again skips it as "Erased — skipped". A USN the student only typed themselves is just deleted: it is never suppressed and never removes a sheet row, because it may belong to someone else. As elsewhere, an erased student can remain in nightly backups for up to 14 days.
- **Demo data.** `python -m app.seed --demo` creates only made-up `@example.com` accounts (including two public alumni with cards and three published letters for the Phase 6 demo) and is refused when `ENV=production`. Run it only on a separate demo copy (see `deploy/README.md`).

## Legacy Cards (Phase 6)

A Legacy Card is a one-page, shareable summary an alumnus can hand to juniors ("Walked it first. Juniors are following."). It is never created for anyone who has not already chosen to be public.

- **Who gets one.** A claimed alumnus (graduation year before this year, with an account, in CSE (Data Science), claim not pending) who is a counted person (pre-loaded, staff-verified or vouched for, as everywhere else) and whose profile is **shown publicly** (`public_campus`, the same consent as the seniors lists) and who has at least one outcome event (job, higher studies or another path). The card is on once they qualify and can be turned off at any time with "Show my card" on `/me`. Anyone else is shown a plain reason and no link; someone not yet confirmed by the department is told their profile needs confirming first.
- **What the card shows, and nothing else.** The display name, "Class of {year} · CSE (Data Science)", and the first outcome only: role and company, or "Higher studies — {program}", or "Other path". On a job card it may add "{N} juniors are aiming for {role}", only when N is 5 or more (K = 5 as everywhere else). No email, USN, other timeline events, skills or contact details. These are the alumnus's own details, already public on the role pages by their choice.
- **The link is unlisted, not private.** The address is `/card/{slug}` with a random 10-character slug stored on the person. It cannot be guessed or listed, and the page and share image are marked `noindex`. Anyone who is given the link can open it, and the alumnus decides who gets it: the "Copy link", "Share on WhatsApp" and "Download image" buttons only carry the card URL or image.
- **Turning it off.** Switching the card off, switching the profile to private, or erasing the profile makes the link return "not found" at once, with the same answer as for an unknown slug. Switching it on again, or switching the profile back to public after it was private, issues a **new** slug, so an old link never comes back.
- **Limits we cannot control.** A copy of the share image or a link preview already cached by WhatsApp, LinkedIn or a search tool may stay visible on their side after the card is turned off, and the image route may show the old card for up to an hour. Anyone who was shown the card can also screenshot it.
- **Abuse limit.** The public card endpoint is rate limited per IP address (`CARD_PER_IP_PER_MINUTE`, 60 a minute by default) so slugs cannot be tried in bulk.
- **Export and erasure.** "Download my data" includes the card state and, while the card is on, its link. "Delete my profile and data" deletes the slug and the card.

## Letters (Phase 6)

A time-capsule letter is a short note (up to 1,200 characters, plain text) from an alumnus to juniors, locked until the reader reaches a chosen semester.

- **Who can write.** A counted alumnus (the same rule as role explainers: pre-loaded, staff-verified or vouched for), claim not pending, writing about a role they actually held. At most 3 live (pending or published) letters each. They can delete their own letters at any time.
- **Staff review first.** Nothing is shown until staff publish it from "08 — Letters" on `/staff`. Staff see the letter text, the author's name and batch, and the author's email (so they can follow up); a rejected letter is shown to nobody.
- **Who can read.** Only signed-in current CSE (Data Science) students (graduating this year or later, claim not pending). A letter opens when the student's current semester reaches its "opens in semester" (worked out from graduation year and today's date: August starts the odd semester). It appears on the role page ("Letters from seniors") and in the student's "My path" for their target role. Alumni, other accounts and signed-out visitors see only a line saying seniors leave letters for juniors who sign in as a student.
- **No counts for locked letters.** A student with letters still locked sees only "More letters from seniors open in later semesters." There is no number of letters or authors, so a small count cannot point at a person. A letter whose author has since become private is still shown, but without a name (see below), unless fewer than 5 counted people hold the role: then only public authors' letters are shown at all, and a role hidden on the role page is hidden here too (the locked-letter line is worked out only over letters that could be shown).
- **How the author is named.** By display name and class ("{name}, Class of {year}") only if the author's profile is public; otherwise "A CSE (Data Science) senior, Class of {year}". An author who stops counting (for example a withdrawn vouch) or no longer holds the role stops being shown.
- **Export and erasure.** "Download my data" includes the author's own letters and their status. "Delete my profile and data" deletes every letter with the profile.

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
- Constellation complements (accepted for now): a node's count minus an edge's count gives the number of people who had A but not B, and that difference can be below 5. This is the same class of disclosure as a pathway's cohort size minus a row's count: it reveals a count, not who those people are, and only pairwise. Whether to round or perturb published counts branch-wide is an open decision for later.
