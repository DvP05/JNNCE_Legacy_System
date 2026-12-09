# Phase 4: Pilot Launch — Design

**Status:** awaiting owner approval, 2026-12-09.
**Replaces** the roadmap's Phase 4 row ("Trust, moderation & proctors") for now. The owner chose to put a first live pilot ahead of new features. Proctors, proof uploads, and record-level Trust Ladder badges move to a later phase.

## 1. Intent

Get JNNCE Legacy into the hands of real CSE students and alumni, running on a JNNCE college server.

Data arrives in two waves:
1. The department's existing records are imported first, so juniors see real paths on day one.
2. Imported alumni are then invited to claim and complete their own records.

The rest of the product (Phases 1–3) exists and works on seed data. What stands between it and a pilot:
- It isn't deployable.
- It can't send sign-in emails.
- It has no way to load real records.
- It hasn't been hardened for the open internet.

**Success for the pilot:**
- The site is live at a public HTTPS address.
- Real CSE data is loaded, so role pages, the River and Twins show real paths rather than seed data.
- Alumni receive invites and claim their records.
- Juniors sign in and use it.
- The department can run it day to day without the student team in the room.

## 2. Goals, non-goals, anti-goals

**Goals**
1. A deployment bundle the college IT team can install from written steps, on Linux with Docker. It needs:
   - automatic HTTPS;
   - nightly backups with a tested restore;
   - a one-command update.
2. Production hardening for public exposure:
   - config that refuses to start with development defaults;
   - secure cookies, security headers, request limits on public endpoints.
3. Working sign-in email in production through SMTP, using whatever relay the college provides.
4. **Department import**, run by staff in the staff console: a standard spreadsheet template, upload, row-by-row validation, preview, then commit. Re-importing the same file updates records rather than duplicating them.
5. **Alumni invites:**
   - one claim link per imported person;
   - sent by email in throttled batches, or exported as a list for WhatsApp;
   - each person's status tracked (not invited / invited / claimed), with resend.
6. A small staff **pilot dashboard** of counts (imported, invited, claimed, signed-in juniors, saved activity) so the department can see whether the pilot is working.
7. A **list of questions for college IT** and a pilot runbook.

**Non-goals (this phase)**
- Record-level Trust Ladder badges, per-event vouching, proof/document uploads, report-a-record flow, proctor mentee view, roadmap saving.
- Ask the Legacy, Gap Radar, VTU course mapping, Letters, Legacy Cards.
- Google sign-in, multi-branch UI (the pilot is CSE only), resume → timeline extraction.
- High availability or multi-server setup. One server is enough for a pilot.

**Anti-goals** (failure even if it "works")
- An imported person becomes publicly named without having claimed their record and opted in.
- Department data (USNs, emails) leaks to anyone who isn't staff, or survives a person's erase request.
- The site sends a flood of emails, or gets the college mail domain flagged as spam.
- The deployment only works when a student team member is present: undocumented steps, secrets in someone's laptop, no backups.
- k = 5 suppression, counted-person rules or safe vocabulary are weakened to make real data "look fuller".

## 3. Constraints

- **Server, assumed and to be confirmed by IT:** Linux with Docker Engine and the Compose plugin, a public DNS name under `jnnce.ac.in`, and inbound ports 80/443.
- **Data protection (DPDP):**
  - imported personal data is used only for the stated purpose (letting alumni claim their records and building k-safe aggregates);
  - USN and email are staff-only;
  - erase removes them;
  - the privacy notice covers department-supplied data.
- **The development machine can't run Docker** (no WSL), and Windows App Control blocks some binaries. Container images are therefore built and smoke-tested in **GitHub Actions CI**, not locally.
- **Every earlier phase constraint still binds:**
  - K_MIN = 5;
  - only counted people appear in aggregates;
  - aggregate_only people are never named;
  - safe vocabulary;
  - first-load JS ≤150 kB;
  - the Legacy Ledger design profile;
  - the anti-slop and contrast gates;
  - `uv run python -m …`;
  - vitest 3 / vite 6 pinned.

## 4. Approaches considered (hosting)

| Option | Trade-off | Outcome |
|---|---|---|
| Managed cloud (Vercel + Render/Railway + Neon, email service) | Fastest, least upkeep. Data sits with third parties, and there are several accounts | Not chosen |
| One rented VM (compose + reverse proxy) | Cheap and simple. Someone must patch and back it up | Not chosen |
| **College server** | Data stays on campus, which builds department trust. Depends on college IT for access, DNS, HTTPS and uptime | **Chosen by owner** |

Within the college-server option, Docker Compose was chosen over native Windows services, because it gives IT one reproducible bundle. If IT says Windows or no Docker, Section 6.1 is reworked, and only that section.

## 5. Decisions already made

- Hosting on a college server, Linux + Docker assumed (owner, 2026-12-09).
- Department data first, then alumni invites (owner).
- Pilot = CSE only.
- Claim identity is checked by invite type: an email invite needs a matching sign-in email, and a shared link needs the USN plus staff approval (owner, 2026-12-09; Section 6.5).
- Department data template: the standard defined below (owner delegated: "go with the standard").

## 6. Design

### 6.1 Deployment bundle (`deploy/`)

- **Images:**
  - `backend/Dockerfile`: Python slim with uv. It runs `alembic upgrade head` on start, then uvicorn with several workers, behind the proxy.
  - `frontend/Dockerfile`: Next.js `output: "standalone"` build.
- **`deploy/compose.yml`** runs four services:
  - `db`: Postgres 16 on a named volume. Not exposed to the host network.
  - `api`
  - `web`
  - `proxy`: Caddy, with automatic Let's Encrypt HTTPS, security headers and gzip. It routes `/api/*` to api and everything else to web.
- **`deploy/.env.example`** documents every setting. It includes a new `ENV` setting (`development` | `production`, default `development`). A start-up check refuses to run when `ENV=production` and any of the following hold:
  - the secret key is still the dev default or shorter than 32 bytes;
  - `COOKIE_SECURE` is false;
  - the email backend isn't `smtp`;
  - `ADMIN_EMAILS` is empty;
  - the public base URL isn't `https`.
- **Backups:** a `backup` service runs `pg_dump` nightly into a mounted host folder and keeps 14 days. `deploy/RESTORE.md` holds restore steps, tested in CI by restoring a dump into a fresh container.
- **Update:** `git pull && docker compose up -d --build`, documented in `deploy/README.md`. Migrations run automatically on api start.
- **Seed data is never loaded in production.** The seed command refuses when `ENV=production`.
- **CI** (GitHub Actions, on push to main) does the following:
  1. Builds both images.
  2. Brings the compose stack up with a test `.env` (proxy in plain HTTP mode).
  3. Hits `/api/health` and the landing page.
  4. Runs a backup and restore cycle.

  This is the substitute for local Docker testing.

### 6.2 Production hardening

- Add an `/api/health` endpoint that checks the database.
- **Request limits, in-process and per IP plus per email:**
  - magic-link requests: a few per email per hour and a cap per IP;
  - search and autocomplete: per-IP burst limit;
  - claim and vouch preview/confirm: per-IP limit.

  Over the limit, return `429` with a plain message.
- Session cookies are `Secure` and `SameSite=Lax` in production. CORS only allows the site's own origin.
- Errors are logged to stdout as structured lines, without tokens or emails. Caddy access logs rotate.
- The `NEXT_TEST_PROXY` gate stays off in production (already done in Phase 3).

### 6.3 Email in production

- Use the existing SMTP sender (Phase 2b), switched on through env settings. It works with the college's SMTP relay, or with any provider if the college can't offer one. IT is asked which (Section 7).
- Messages are plain text only, using the existing text sender, with no tracking.
- **Bulk invites go through a database-backed outbox** (`invite_outbox` rows). A background loop inside the api container drains it.
  - Only one worker sends at a time. It holds a Postgres advisory lock, so the rate (default 20/min) and the daily cap hold across all uvicorn workers.
  - A send-time SMTP failure marks the invite "failed" with the reason, rather than dropping it.
  - There is no inbound bounce processing, so failures at send time are the only signal.
- The IT list asks for SPF/DKIM on the sender domain, so mail isn't marked as spam.

### 6.4 Department import

**Template**: an `.xlsx` workbook with two sheets, or the same columns as two CSV files. The template and a filled sample with fake names are downloadable from the import page.

*Sheet `people`* has one row per graduate:

| Column | Required | Notes |
|---|---|---|
| `usn` | yes | VTU USN, e.g. `4JN19CS001`. Unique key for re-import. Staff-only |
| `name` | yes | Full name |
| `email` | no* | Personal email for the invite. Staff-only. *Needed for email invites; otherwise a WhatsApp link only |
| `batch_year` | yes | Graduation year |
| `outcome` | no | `job`, `higher_studies`, `other` |
| `company` | if job | Employer name → the job event's `org_entity_id` (company entity) |
| `role` | if job | Job title as recorded → the job event's `entity_id` (role entity) |
| `program` | if higher_studies | e.g. "MS Computer Science, TU Munich" → the higher_study event's `entity_id` (program entity, as the seed does) |
| `channel` | no | `on_campus`, `off_campus`, `ppo`, `referral` |
| `segment` | no | `service`, `product`, `gcc`, `startup`, `core`, `govt_psu`, `academia` |
| `outcome_semester` | no | Defaults to 8 |

*Sheet `events`* (optional) has one row per internship, project or certification:

| Column | Required | Notes |
|---|---|---|
| `usn` | yes | Must exist in `people` (this file or already imported) |
| `kind` | yes | `internship`, `project`, `course`, `certification`, `honor` (the existing non-outcome event kinds; outcomes come from the `people` sheet as `job` / `higher_study` / `other_outcome`) |
| `name` | yes | Title / course name |
| `company` | internship | Org name |
| `domain` | project | Project area |
| `skills` | no | Semicolon-separated skills, stored as the event's skills (the existing EventSkill link) |
| `semester` | no | 1–8 |

**Flow** (staff console → "Import"):
1. Download the template.
2. Upload a file.
3. The server parses and validates every row without writing anything. It returns a preview:
   - counts of new, updated, unchanged and error rows;
   - row-level errors, with sheet, row number and reason (bad USN format, unknown kind, duplicate USN in the file, missing required field);
   - entity names that will create new vocabulary (a new company or role), so staff can fix spelling variants before commit.
4. Staff commit. Rows with errors are skipped and listed, and the rest is written in one transaction.
5. An import summary is kept: who imported, when, file name, and counts.

**Writing rules:**
- Imported persons are `origin = import`, `visibility = aggregate_only`, `claimed = false`. Their events are `verification = staff_verified`. They count in aggregates under the existing counted-person rule, which already includes import, but are never named until they claim and opt in to `public_campus`.
- USN and email go in a new staff-only table, `person_contact` (person_id, usn unique per branch, email, timestamps). Public schemas never return them. They are deleted on erase.
- Entities are matched through the existing Unicode-aware normalized keys, so "Infosys Ltd" and "infosys" map the same way as anywhere else.
- **Re-import is idempotent by USN.** A re-import changes import-origin data only for people who haven't claimed. Once someone has claimed, staff re-imports no longer overwrite their record: their row is reported as "claimed — skipped".
- `outcome = other` imports as an `other_outcome` event, which needs no entity.

**Erasing someone who never claimed.** An imported person has no account, so the existing self-service erase can't reach them. The design adds two pieces:
- **A staff action, "Erase imported person".** It deletes the person, their events, links and `person_contact`, behind a named confirmation. This is how the department honours a request that arrives by email or in person.
- **A suppression list.** Erase stores a keyed hash of the USN, an HMAC using the server secret, in `erased_usn`. The actual USN is not kept. Import checks every row against the list and reports matches as "erased — skipped", so re-importing the department file never brings an erased person back.

Self-service erase after claiming adds the same suppression entry.

### 6.5 Alumni invites

- **Staff console → "Invites":**
  - a filterable list of imported people (batch, status, has email);
  - each row shows its status: not invited / invited (date, count) / claimed / bounced-failed.
- **Actions:**
  - **Send invites** to the selected people who have an email. This creates or reuses a claim link and queues the email through the throttle.
  - **Copy link** for one person, so staff can send it on WhatsApp.
  - **Export links** as CSV (name, batch, link) for bulk WhatsApp sharing by class reps.
  - **Resend** to people already invited.
- The invite email uses the existing claim flow (Phase 2b). On claiming, the alumnus:
  1. signs in;
  2. sees their imported record;
  3. confirms or edits it;
  4. chooses their visibility;
  5. accepts consent.
- Claim links keep their existing expiry and single-use rules. A resend issues a fresh link.

**Proof of identity when claiming (owner decision, 2026-12-09: check by invite type).** Each claim link records how it was sent, as `email` or `shared` (copy link or CSV export for WhatsApp).
- **Email invite:** the claim completes at once only if the signed-in account's email matches the imported `person_contact.email`, compared case-insensitively. If it doesn't match, the claim becomes **pending staff approval**.
- **Shared link:** the claimant must also enter their USN, which must match `person_contact.usn`. A wrong USN is refused, and repeated wrong attempts are rate-limited. A correct USN makes the claim **pending staff approval**.
- **While a claim is pending:**
  - the claimant can view and edit the record;
  - the record stays `aggregate_only`, so it still counts in totals but is never named;
  - the claimant cannot switch it to `public_campus`;
  - staff can't hand out another claim on that person.
- **Staff approve or reject.** Pending claims appear in a staff queue (a tab beside Invites) showing claimant email, typed USN result, person and batch.
  - Approve completes the claim.
  - Reject detaches the account and voids the link.
- Self-service and staff-issued claim links from Phase 2b, for people with no `person_contact` row, keep their current behaviour.

### 6.6 Pilot dashboard (staff)

The dashboard shows counts only; staff can already see the people behind them:
- imported people;
- invited people;
- claimed people;
- public opt-ins;
- self-service sign-ups split by alumni vs student;
- weekly active signed-in users;
- Twins and Pathway views in the last 7 days.

The last two items need two minimal additions:
- **A view counter, kept server-side on the API.** It counts calls to the pathway and twins endpoints per day, with no user IDs, IPs or cookies, and adds no frontend JavaScript.
- **An `account.last_seen_at` timestamp,** updated at most once a day per session, for weekly active users.

No third-party analytics.

### 6.7 Docs and handover

- `deploy/README.md`: install, configure, first staff account, update, backup and restore, logs, troubleshooting.
- `docs/pilot-runbook.md`, for the department, in order:
  1. Prepare the spreadsheet.
  2. Import.
  3. Check the preview.
  4. Send invites in batches.
  5. Watch the dashboard.
  6. Handle an erase request.
- `docs/college-it-questions.md`, the list to confirm with IT:
  - OS and Docker;
  - DNS name;
  - ports 80/443;
  - SMTP relay details;
  - SPF/DKIM;
  - backup storage location;
  - who has server access.
- `docs/privacy.md`: a section on department-supplied data. It states the purpose, that USN and email are staff-only, the claim flow, erase, and the pilot's data location (college server).

## 7. Calls made by the designer (owner may override)

1. **Imported records are trusted as `staff_verified`,** since the department is the source. This makes "Verified only" useful on day one.
2. **USN and email are stored, staff-only.** They're needed to make re-import idempotent and to send invites. Both are deleted on erase.
3. **A claimed record is never overwritten by re-import.** The alumnus owns it after claiming.
4. **In-process rate limits** (no Redis). That's enough for one server.
5. **Default send rate:** 20 emails per minute, with a daily cap, until IT confirms relay limits.
6. **xlsx and CSV both accepted.** Department staff usually work in Excel.
7. **RC6 (sub-K complement counts on the Constellation) stays as documented.** Rounding is not added for the pilot. It remains the owner's open decision before a wider launch.
8. **Proctors, proof uploads and Trust Ladder badges are deferred** to the next phase.
9. **No sample of the department's data exists yet,** so the design treats email and WhatsApp invites as equally important. The template is the department's to fill in.
10. **Erasing someone who never claimed** is a staff action plus a keyed-hash USN suppression list (Section 6.4).
11. **Invites:** a database outbox with an advisory lock; send-time failures only; plain-text email.
12. **Analytics:** server-side endpoint counts plus `last_seen_at`; no frontend JavaScript.

## 8. Left to the builder

- Exact Dockerfile and Compose details, including image versions, worker count and Caddy config syntax.
- The rate-limit window sizes, within the spirit of Section 6.2.
- How the xlsx parser is chosen. It must be pure Python, because Windows App Control blocks native wheels on the dev machine.
- UI layout of the Import, Invites and Dashboard screens, within the Legacy Ledger profile and the existing staff console patterns.
- The email copy, which is plain, short and specific.
