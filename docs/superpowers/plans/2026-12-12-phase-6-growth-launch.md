# Phase 6: Growth and Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend tasks follow `/.ux-profile.md` ("The Legacy Ledger").

**Goal:** This phase delivers:
- **Legacy Cards:** a public card page for each alumnus, with a share image.
- **Time-Capsule Letters:** letters from alumni to juniors, opened by semester.
- **Release USN:** a staff action to release a typed USN.
- **Launch check:** a Lighthouse pass on low-end mobile settings, with fixes.

**Architecture:**
- Backend: a new `app/growth/` package with three modules: `alumni.py` (alumnus, semester and first-outcome helpers), `cards.py` and `letters.py`. Migration `0010_growth` adds card fields on `person` and a `time_capsule_letter` table. The staff USN release goes in `app/proctor/`.
- Frontend: a public `/card/[slug]` route with a `next/og` image, `/me` sections, a role-page letters block, letters in My path, and staff section 08.

**Tech Stack:** Existing FastAPI, SQLAlchemy, Alembic and Postgres backend; Next.js 15 (built-in `next/og`); Lighthouse via `npx lighthouse` for the launch check. No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-12-phase-6-growth-launch-design.md`. Its sections 6, 7 and 7a are binding. All earlier specs, `docs/privacy.md` and the Phase 4/5 rulings still bind.

## Global Constraints

- **Earlier rules still bind:**
  - K_MIN = 5 and the counted-person rule (`privacy.counted_person()`);
  - aggregate_only people are never named;
  - R6: claim-pending people may view but get 409 `CLAIM_WAITING` on writes;
  - every write route calls `session.commit()` explicitly, with durability proven through a separate `Session(test_engine)` or a commit spy;
  - use `uv run python -m …`, and leave `app/_pgdriver.py` untouched;
  - keep vitest 3 / vite 6 pinned;
  - first-load JS ≤150 kB per route;
  - `check:slop` and `check:contrast` must pass;
  - at 375px, `scrollWidth ≤ 375`;
  - tap targets ≥44px;
  - one `role=alert` per form;
  - no `dangerouslySetInnerHTML`.
- **Pilot branch:** internal code `"CSE"`. Use the `PILOT_BRANCH_*` constants (`backend/app/branch.py`, `frontend/lib/branches.ts`) for names. Display text is "CSE (Data Science)".
- **Alumnus:** a person with an account who is claimed (or self-service), not claim-pending, in CSE, with `batch_year < current UTC year`.
- **Current semester** of a student, from `batch_year` and today:
  - `years_left = batch_year − year`;
  - Aug–Dec (odd term): `sem = 7 − 2·(batch_year − year − 1)`;
  - Jan–Jul (even term): `sem = 8 − 2·(batch_year − year)`;
  - clamp to 1..8.
- **First outcome:** the earliest event with kind in {job, higher_study, other_outcome}. Order by `coalesce(start_date, end_date)` ascending (nulls last), then `semester` ascending (nulls last), then `id`.
- **Card eligibility:**
  - the person is an alumnus, `public_campus`, and has `card_enabled = true`;
  - they have a first outcome.
  - Ineligible reasons, exact text:
    - not public: `"Cards are for alumni who show their profile publicly."`
    - no outcome: `"Add your first job or higher studies to your timeline to get a card."`
    - not an alumnus: `"Cards are for alumni."`
- **Card slug:** a random 10-character URL-safe token. It is unique, created on first enable, and regenerated when the card is re-enabled after being turned off.
- **Juniors line:** `"{N} juniors are aiming for {role}"`. N is the number of current students (`is_student`, not claim-pending) whose `student_target` is the card's first-outcome role. The line is shown only when N ≥ 5, and only on job cards.
- **Card fixed copy:** `"Walked it first. Juniors are following."` The class line reads `"Class of {batch_year} · CSE (Data Science)"`.
- **Public card API:** `GET /api/cards/{slug}`, rate-limited by a `CARD_PER_IP` limiter (`settings.card_per_ip_per_minute = 60`). Unknown and ineligible slugs give the same 404, `"Card not found."`.
- **Letters:**
  - body ≤1200 characters, stripped, non-empty;
  - `open_semester` 1–8;
  - at most 3 live (non-rejected) letters per author; the 4th gives 422 `"You can have 3 letters at a time."`;
  - authors must be alumni who are counted people, writing about a role from one of their own job events; any other role gives 422 `"Write about a role you held."`;
  - staff moderate letters (pending, published or rejected).
- **Letter readers:**
  - Signed-in current students only. They see published letters with `open_semester ≤` their current semester.
  - An author is named only if `public_campus`; otherwise the byline is `"A CSE (Data Science) senior, Class of {year}"`.
  - When locked letters exist, show the teaser `"More letters from seniors open in later semesters."` with no counts.
  - Everyone else sees `"Seniors leave letters for juniors; sign in as a student to read them."`.
- **Release USN:**
  - Staff-only. Exists only for a shared, matched row whose match is a typed `student_usn`.
  - Never releases a department USN.
  - A row with nothing to release gives 409 `"No typed USN to release."`.
  - `typed_usn_match` is never present in proctor responses.
- **Launch-check targets:** LCP ≤3.0 s, TBT ≤300 ms, CLS ≤0.1, and Lighthouse Accessibility ≥95, measured on mobile with simulated Slow 4G and 4× CPU against `next build && next start`. "No route heavier" and the 150 kB cap win over these targets. Misses are recorded in `docs/launch-check.md`.

## Review Focus

1. **Card leaking more than the alumnus chose to publish.** This covers:
   - non-public, claim-pending or not-yet-alumni people;
   - a turned-off card;
   - juniors count N < 5;
   - another person's data;
   - a guessed or enumerated slug;
   - an image route that serves an ineligible card.

   Pinned in Tasks 2 and 4.
2. **Letters shown too early or to the wrong people.** This covers:
   - an unopened semester;
   - a non-student or alumnus reader;
   - an anonymous request;
   - a rejected or pending letter;
   - a byline naming a non-public author.

   Pinned in Task 3.
3. **First-outcome edge cases.** This covers null dates, ties, a person whose only outcome is higher_study or other_outcome, and a later job not overriding an earlier outcome. Pinned in Task 1.
4. **Semester boundary math.** This covers July vs August, graduation year, and clamping for batches far in the future or the past. Pinned in Task 1.
5. **Release USN freeing a department USN, or exposing match info to proctors.** Pinned in Task 4.

---

## File Structure

```
backend/alembic/versions/0010_growth.py                        # Task 1
backend/app/models.py                                          # + Person.card_slug, card_enabled; TimeCapsuleLetter; LetterStatus (Task 1)
backend/app/growth/__init__.py, alumni.py                      # is_alumnus, current_semester, first_outcome (Task 1)
backend/app/growth/cards.py, card_routes.py, schemas.py        # Task 2
backend/app/growth/letters.py, letter_routes.py                # Task 3
backend/app/proctor/{views,routes}.py                          # typed_usn_match + release (Task 4)
backend/app/config.py, ratelimit.py                            # CARD_PER_IP (Task 2)
backend/app/pilot/erase.py, profile/routes.py                  # erase + export (Task 3)
backend/tests/test_growth_alumni.py, test_cards.py, test_letters.py, test_release_usn.py
frontend/app/card/[slug]/page.tsx, opengraph-image.tsx         # Task 5
frontend/components/YourCard.tsx                               # /me section (Task 5)
frontend/components/Letters.tsx, YourLetters.tsx, StaffLetters.tsx   # Task 6
frontend/app/roles/[roleKey]/page.tsx, app/me/page.tsx, MeSectionNav.tsx, MyPath.tsx, app/staff/page.tsx, StaffProctors.tsx  # Tasks 5–6
frontend/lib/api.ts, lib/session.ts
frontend/e2e/growth.spec.ts, docs/launch-check.md, docs/privacy.md, README.md, docs/demo-script.md   # Task 7
```

---

### Task 1: Data model and alumni helpers

**Files:**
- Modify: `backend/app/models.py`.
- Create: `backend/alembic/versions/0010_growth.py`, `backend/app/growth/__init__.py`, `backend/app/growth/alumni.py`.
- Test: `backend/tests/test_growth_alumni.py`.

**Interfaces:**
- **Produces:**
  - `Person.card_slug: str | None` (String(16), unique, nullable).
  - `Person.card_enabled: bool` (default true, server_default true).
  - `LetterStatus(StrEnum)`: `pending`, `published`, `rejected`.
  - `TimeCapsuleLetter`: `id`, `author_person_id` (FK person CASCADE), `role_entity_id` (FK entity), `open_semester` int (CHECK 1..8), `body` Text, `status` (default pending), `created_at`, `decided_at`, `decided_by_account_id` (FK account SET NULL), and an index on (`role_entity_id`, `status`).
  - In `app/growth/alumni.py`:
    - `is_alumnus(session, person, today: date | None = None) -> bool`
    - `current_semester(batch_year: int, today: date | None = None) -> int`
    - `first_outcome(session, person_id) -> Event | None`
    - `first_outcome_label(session, ev) -> dict`, returning `{kind: "job"|"higher_study"|"other_outcome", role_key, role_name, company_name, program_name}` with irrelevant fields set to None.

- [ ] **Step 1: Write the failing tests:**

```python
def test_current_semester_boundaries():
    assert current_semester(2027, date(2026, 12, 10)) == 7
    assert current_semester(2027, date(2026, 7, 31)) == 6
    assert current_semester(2027, date(2026, 8, 1)) == 7
    assert current_semester(2026, date(2026, 3, 1)) == 8
    assert current_semester(2031, date(2026, 12, 1)) == 1  # clamp
    assert current_semester(2020, date(2026, 12, 1)) == 8  # clamp

def test_first_outcome_earliest_any_kind(...): ...      # higher_study 2021 before job 2023 → higher_study
def test_first_outcome_nulls_last_then_semester_then_id(...): ...
def test_is_alumnus_rules(...): ...                    # batch < year, claimed, not pending, has account
```

- [ ] **Step 2: Run them and confirm they fail.** Run `cd backend && uv run python -m pytest -q tests/test_growth_alumni.py`.
- [ ] **Step 3: Implement the models, the migration (downgrade drops the table and columns), and `alumni.py`.** Reuse `claim_pending` from `app/profile/service.py`.
- [ ] **Step 4: Check the migration and the suite.** Run upgrade, then downgrade -1, then upgrade, then the full suite. Everything must pass.
- [ ] **Step 5: Commit** with message `feat(db): growth data model and alumni helpers`.

### Task 2: Legacy Cards API

**Files:**
- Create: `backend/app/growth/cards.py`, `card_routes.py`, `schemas.py`.
- Modify: `backend/app/config.py` (`card_per_ip_per_minute = 60`), `backend/app/ratelimit.py` (`CARD_PER_IP`, added to `ALL_LIMITERS`), `backend/app/main.py`.
- Test: `backend/tests/test_cards.py`.

**Interfaces:**
- **Consumes:** Task 1 helpers; `is_student` (`app/path/students.py`); `StudentTarget`.
- **Produces:**
  - `CardOut(display_name, batch_year, branch_short, outcome_kind, role_name|None, company_name|None, program_name|None, juniors: int|None, slug)`. `juniors` is None unless the card is a job card and N ≥ 5.
  - `MyCardOut(eligible: bool, enabled: bool, reason: str|None, url: str|None, card: CardOut|None)`, where `url = f"{settings.public_base_url}/card/{slug}"`.
  - `public_card(session, slug) -> CardOut`, which raises `LookupError` when the card is missing or ineligible.
  - `my_card(session, account) -> MyCardOut`.
  - `set_card_enabled(session, account, enabled: bool) -> MyCardOut`. Enabling from off issues a new slug. A claim-pending person gets 409. A non-alumnus gets 422 with the reason.
- **Routes:**
  - `GET /api/cards/{slug}`: public, behind `CARD_PER_IP`; returns 404 `"Card not found."`.
  - `GET /api/me/card`.
  - `PUT /api/me/card` with body `{enabled}`; commits.

- [ ] **Step 1: Write the failing tests.** Each item below is one test.
  - An eligible public alumnus with a job gets a card with role and company.
  - A higher-studies card shows `program_name` and has no `juniors`.
  - An `aggregate_only` alumnus gets 404 publicly and their reason in `/me`.
  - A claim-pending alumnus gets 404.
  - A not-yet-graduated student is ineligible with `"Cards are for alumni."`.
  - No outcome gives the exact reason.
  - Turning the card off gives 404, and re-enabling gives a new slug while the old one is 404.
  - `juniors` is None at N=4 and 5 at N=5 (current students only; a graduated person's target doesn't count).
  - The response never contains an email or USN.
  - The rate limit returns 429.
  - The PUT is durable.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite and confirm it passes.**
- [ ] **Step 5: Commit** with message `feat(api): legacy cards`.

### Task 3: Time-Capsule Letters API, erase and export

**Files:**
- Create: `backend/app/growth/letters.py`, `letter_routes.py`.
- Modify: `backend/app/growth/schemas.py`, `backend/app/main.py`, `backend/app/pilot/erase.py` and `backend/app/profile/service.py` (erase deletes letters and clears the card slug; the cascade covers the person delete, so assert it), `backend/app/profile/routes.py` (export adds `letters` and `card`).
- Test: `backend/tests/test_letters.py`.

**Interfaces:**
- **Consumes:** Task 1 helpers; `privacy.counted_person`; how explainers derive `writable_roles` (`app/explainers/service.py`); the `CLAIM_WAITING` message.
- **Produces:**
  - `letter_roles(session, account) -> list[tuple[role_key, role_name]]`: roles from the author's own job events. Empty unless the author is an alumnus and counted.
  - `LetterOut(id, role_key, role_name, open_semester, body, status, created_at)` for the author's own letters.
  - `ReaderLetterOut(id, open_semester, body, byline)`.
  - `ReaderLettersOut(letters: list[ReaderLetterOut], teaser: str|None, note: str|None)`:
    - for a current student, `note` is None and `teaser` is set only when locked letters exist;
    - for anyone else, `letters=[]`, `teaser=None` and `note` is the signed-out line.
- **Routes:**
  - `GET /api/me/letters/roles`
  - `GET /api/me/letters`
  - `POST /api/me/letters` with body `{role_key, open_semester, body}`; returns 201 and commits.
  - `DELETE /api/me/letters/{id}`; own letters only, returns 204 and commits.
  - `GET /api/roles/{role_key}/letters`: optional account. It reads like the role page, scoped to the CSE branch, and works without sign-in.
  - Staff: `GET /api/staff/letters?status=`, `POST /api/staff/letters/{id}/publish|reject`. Each returns 204 and commits; a non-pending letter gives 409 `"Already decided."`.

- [ ] **Step 1: Write the failing tests.** Each item below is one test.
  - Writing requires an alumnus who is counted. A claim-pending author gets 409. A role the author didn't hold gives the exact 422. The 4th live letter gives the exact 422. The body limit is enforced and `open_semester` must be 1–8.
  - A student in sem 5 sees published letters with `open_semester` ≤5 and gets the teaser when a sem-6 letter exists. The teaser text has no digits.
  - Pending and rejected letters are never shown.
  - A non-public author gets the anonymous byline, and a public author is named.
  - An alumnus reader, an anonymous reader and a non-student each get the signed-out note and an empty list.
  - Staff publish and reject work, members get 403, and a second decision gives 409.
  - Delete is own-only (404 otherwise).
  - Erase removes letters and clears the card slug.
  - Export includes `letters` and `card`, and `test_data_rights` is updated deliberately.
  - Writes are durable.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite and confirm it passes.**
- [ ] **Step 5: Commit** with message `feat(api): time-capsule letters`.

### Task 4: Staff "Release USN" API

**Files:**
- Modify: `backend/app/proctor/views.py` (staff-only `typed_usn_match` on the staff lens rows) and `backend/app/proctor/routes.py`.
- Test: `backend/tests/test_release_usn.py`.

**Interfaces:**
- **Produces:**
  - The staff lens `GET /api/staff/proctors/{pid}/view` rows gain `typed_usn_match: bool`. It is true only for shared, matched rows whose match came through `StudentUsn` with no `PersonContact`. Proctor routes return rows without this field.
  - `POST /api/staff/proctors/{pid}/mentees/{mid}/release-usn`: staff only, CSE-scoped. It deletes the matched person's `StudentUsn`, commits and returns 204. Otherwise it returns 409 `"No typed USN to release."`.

- [ ] **Step 1: Write the failing tests:**
  - release frees a typed USN, and the real student can then share with it;
  - a department-USN match gives 409 and leaves everything untouched;
  - an unshared or unmatched row gives 409;
  - the proctor's own `/api/proctor/mentees` JSON has no `typed_usn_match` key;
  - a member gets 403;
  - the release is durable.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite and confirm it passes.**
- [ ] **Step 5: Commit** with message `feat(api): staff can release a typed USN`.

### Task 5: Card page, share image and /me card section

**Files:**
- Create: `frontend/app/card/[slug]/page.tsx` (server, uses `generateMetadata`), `frontend/app/card/[slug]/opengraph-image.tsx` (`next/og` `ImageResponse`, 1200×630, `revalidate = 3600`, fonts loaded from local files the app already ships or from `public/fonts`), `frontend/components/YourCard.tsx`.
- Modify: `frontend/app/me/page.tsx` and `frontend/components/MeSectionNav.tsx` (new section `card`, labelled "Your Legacy Card", shown only to alumni or anyone who has a card state), `frontend/lib/api.ts`, `frontend/lib/session.ts`.
- Test: `frontend/tests/YourCard.test.tsx`, `frontend/tests/CardPage.test.tsx`.

**Interfaces:**
- **Consumes:** Task 2 routes.
- **Produces:**
  - **Card page:** an unknown slug calls `notFound()`.
    - Shows `display_name`, `"Class of {batch} · CSE (Data Science)"`, the outcome line, the juniors line when present, and `"Walked it first. Juniors are following."`.
    - Metadata includes `og:title` = `"{name} · JNNCE Legacy"` and `og:description`, which is the outcome line.
  - **Share image:** the same fields in Legacy Ledger paper and ink, with the path-orange line. Cache header: `Cache-Control: public, max-age=3600`.
  - **YourCard:**
    - Eligible: preview plus `"Copy link"`, `"Share on WhatsApp"` (`https://wa.me/?text=` + encoded URL) and `"Download image"` (link to the og image).
    - A `"Show my card"` switch calls the PUT.
    - Ineligible: the exact reason.

- [ ] **Step 1: Write the failing tests:**
  - page copy;
  - `notFound` on 404;
  - YourCard states for eligible, ineligible and turned off;
  - the WhatsApp href is encoded;
  - toggling calls the PUT;
  - one alert on error.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.** If `next/og` cannot render on this machine (App Control), report BLOCKED. Do not swap renderers.
- [ ] **Step 4: Run the checks and confirm they pass:** `npm test`, `npx tsc --noEmit`, `check:slop`, `check:contrast`, `npm run build`. The build table must show `/card/[slug]` and `/me` at ≤150 kB. Fetch the image locally with `next start` and save it to `frontend/test-results/screens/p6-card-og.png`.
- [ ] **Step 5: Commit** with message `feat(web): legacy card page and share image`.

### Task 6: Letters UI and staff screens

**Files:**
- Create: `frontend/components/Letters.tsx` (reader block), `YourLetters.tsx` (author section on /me), `StaffLetters.tsx` (staff section `08 — Letters`).
- Modify: `frontend/app/roles/[roleKey]/page.tsx` (a "Letters from seniors" block, fetched server-side with the viewer's cookie), `frontend/components/MyPath.tsx` (letters for the target role), `frontend/app/me/page.tsx` and `MeSectionNav.tsx` (a "Your letters" section for alumni), `frontend/app/staff/page.tsx` (section 08), `frontend/components/StaffProctors.tsx` (a `"Release USN"` action via InlineConfirm `verb="Release"` on rows with `typed_usn_match`), `frontend/lib/api.ts`.
- Test: `frontend/tests/Letters.test.tsx`, `YourLetters.test.tsx`, `StaffLetters.test.tsx`, plus a release test in `StaffProctors.test.tsx`.

**Interfaces:**
- **Consumes:** Task 3 and Task 4 routes.
- **Produces:**
  - **Reader:** each letter shows `"Opens in Sem {n}"`, the byline and the body as plain text with preserved line breaks (no HTML). The teaser and note strings come exactly from the API.
  - **Author form:** role select (from `/api/me/letters/roles`), a semester select labelled `"Opens in semester"`, and a body textarea labelled `"Your letter"` with a counter `{n}/1200`. The list shows status badges Pending / Published / Rejected, with Delete via InlineConfirm `subject`.
  - **Staff 08:** pending letters show role, semester, author batch and body, with Publish and Reject (confirm).

- [ ] **Step 1: Write the failing tests** for the copy, states, limits, the single alert and the release action.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the checks and confirm they pass:** `npm test`, `tsc`, `check:slop`, `check:contrast`, `build`. The /roles/[roleKey], /me and /staff routes must each be ≤150 kB.
- [ ] **Step 5: Commit** with message `feat(web): time-capsule letters and staff release USN`.

### Task 7: Launch check, e2e and docs

**Files:**
- Create: `frontend/e2e/growth.spec.ts`, `docs/launch-check.md`, `frontend/scripts/launch-check.mjs`. The script runs `npx lighthouse` against a list of URLs with mobile settings and writes JSON summaries to `frontend/test-results/lighthouse/`, which is git-ignored.
- Modify: `frontend/package.json` (a `launch-check` script, plus `lighthouse` as a dev dependency if `npx` won't run it under App Control), `docs/privacy.md` ("Legacy Cards" and "Letters" sections), `README.md`, `docs/demo-script.md` (an optional "Cards and letters" add-on using demo data), and `backend/app/seed.py` (`--demo` adds 2 public alumni cards and 3 published letters across semesters, idempotently, and fixes demo step titles like "Get Linux" to "Learn Linux").

**What to deliver:**
- **`growth.spec.ts`** (desktop), on a fresh DB:
  1. An alumnus signs in and sees "Your Legacy Card". Copy link works.
  2. Visiting `/card/{slug}` signed out shows the card.
  3. Turning the card off makes `/card/{slug}` return 404.
  4. The alumnus writes a letter for sem 5. Staff publish it.
  5. A sem-5 student sees it on the role page. A sem-3 student sees only the teaser.
  6. axe on `/card/{slug}` reports no serious or critical issues.
  7. At 375px, `/card/{slug}` has `scrollWidth ≤ 375`.
- **Launch check:**
  1. Run `npm run build && npm start` against a demo-seeded DB.
  2. Run the script on `/`, `/roles`, `/roles/<seed role>`, `/me` (signed in, via a saved cookie), `/proctor` (signed in) and `/card/<slug>`.
  3. Record before and after numbers per page in `docs/launch-check.md`, against the targets.
  4. Fix what misses. Typical fixes: font subsetting or `display: swap`, deferring below-the-fold client components, image sizing, trimming client JS.
  5. Record any target still missed, with its reason and next step.
  6. List the owner's real-phone check steps.
- **Final run:**
  - backend `uv run python -m pytest -q`;
  - frontend `npm test`, `check:contrast`, `check:slop`, `npx tsc --noEmit`, `npm run build` (paste the route table);
  - `npm run e2e` and `npm run e2e:pwa` on a reset DB.

- [ ] **Step 1:** Write the spec, reset the DB, and run it.
- [ ] **Step 2:** Run the launch check, fix what it finds, and write `docs/launch-check.md`.
- [ ] **Step 3:** Write the docs and the seed additions.
- [ ] **Step 4:** Run everything and confirm it all passes.
- [ ] **Step 5: Commit** with message `test(e2e): cards and letters; launch check; docs`. If launch fixes are substantial, put them in a separate earlier `perf(web): …` commit.

---

## Phase 6 exit criteria
- All suites pass, and CI `deploy-smoke` is green on the branch.
- `docs/launch-check.md` records numbers against the targets.
- A shared card link shows a preview image.
- Deferred: Legacy Wrapped, analytics beyond the dashboard, Ask the Legacy, VTU mapping, and letter-open notifications.
