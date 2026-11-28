# Phase 2a: Privacy Gate, Magic-Link Sign-in & Self-Service Profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Before any real student data enters the system, close the privacy gaps Phase 1 left open. Then let a student or alumnus sign in with an emailed link, create their own legacy profile with explicit purpose-specific consent, edit their timeline, export their data and delete it.

**Architecture:**
- The privacy gate changes the existing pathway and twins services:
  - Only opted-in people ever appear as individual twin cards.
  - Outcome distributions are computed over a wider neighbourhood.
  - Pattern rows and cohort sizes below K_MIN are withheld.
- Auth is backend-owned:
  - Single-use magic-link tokens, stored hashed.
  - A signed, httpOnly session cookie.
  - An `Origin` check on mutating requests.
- The Next.js app proxies `/api/*` to FastAPI, so the cookie stays same-origin.
- Profile and timeline endpoints act only on the signed-in account's own person. Every visibility change writes to the consent ledger.

**Tech Stack:** Same as Phase 1, plus `itsdangerous` (signed cookies). No auth vendor, no email vendor: email delivery sits behind a small sender interface with `console` and `file` backends for dev and tests.

**Spec:**
- `README.md`
- `docs/research-and-vision.md`: §2.3 privacy and DPDP, §3 ★7 Trust Ladder, ★10 two-minute contribution, §6 Phase 2.
- Phase 1 plan: `docs/superpowers/plans/2026-11-27-phase-1-foundation.md`. Its Global Constraints still bind, except where this plan revises them.

**Scope split:** the roadmap's Phase 2 is split in two.
- **This plan (2a):** privacy gate, sign-in, profile, consent, timeline editor, data rights.
- **Phase 2b (later plan):** Google sign-in restricted to the college domain (needs OAuth client credentials from the project owner), resume → confirmed timeline with Claude, claim links, role explainers, PWA shell.

## Global Constraints

- All Phase 1 Global Constraints still apply, with these revisions:
  - **R-P1:** `PathwayResult.cohort_size` is `int | None` and is `None` whenever `cohort_size < K_MIN`. This revises Phase 1 Task 5's `cohort_size == 4` assertion.
  - **R-P2:** a pattern row is returned only if `people >= K_MIN`. Withheld rows are counted in `hidden_rows: int` for each list.
  - **R-P3:** `aggregate_only` people are never returned as a `Twin`. They still count, anonymously, in `outcome_distribution`.
- `outcome_distribution` is computed over the top `DIST_NEIGHBOURHOOD = 20` candidates by similarity (all visibilities). It is `None` (with `suppressed: true`) when that neighbourhood has fewer than K_MIN people.
- Twin cards are the top `k` **public_campus** candidates only.
- Magic-link tokens:
  - `secrets.token_urlsafe(32)`, stored only as a SHA-256 hex digest.
  - Expire after **15 minutes**, single use.
  - At most **1 link per email per 60 seconds**. A blocked request still returns 202.
- `POST /api/auth/request-link` always returns **202** with body `{"status": "sent"}`, whether or not the email exists (no account enumeration).
- Session cookie:
  - Name `legacy_session`, signed with `settings.secret_key` via `itsdangerous.URLSafeTimedSerializer` (salt `"session"`).
  - Payload `{"aid": <account_id>}`, `max_age` **30 days**.
  - Flags: `HttpOnly`, `SameSite=Lax`, `Path=/`. `Secure` when `settings.cookie_secure`.
- Every `POST/PATCH/PUT/DELETE` under `/api` must carry an `Origin` header in `settings.allowed_origins` (default `["http://localhost:3000"]`). Otherwise it returns **403** `{"detail": "bad origin"}`. Requests without a session cookie are exempt, except `/api/me*`.
- Consent purposes are exactly `profile_storage` (required to have a profile) and `public_campus_listing` (required for `public_campus` visibility). Every consent row stores `policy_version` (`settings.policy_version`, default `"2026-11-v1"`).
- User-edited events are always `verification = self_reported`. Editing an event resets it to `self_reported`.
- Event kind → entity kind mapping for user input:
  - course → course
  - project → project_domain (+ skills)
  - internship → company (entity_id and org_entity_id)
  - job → role (+ org company, optional channel)
  - honor → honor_type
  - certification → certification
  - higher_study → program
  - other_outcome → none (title required)
- New settings, all env-overridable:
  - `secret_key` (no default in production; dev default `"dev-insecure-change-me"`, with a startup warning when the dev default is used)
  - `public_base_url = "http://localhost:3000"`
  - `allowed_origins`
  - `cookie_secure = False`
  - `email_backend = "console"` (`console` | `file`)
  - `email_outbox_dir = "<repo>/backend/.outbox"`
  - `admin_emails: list[str] = []`
  - `policy_version`
- Mobile-first: `/login` and `/me` render at 375px with no horizontal scroll.
- Backend commands use `uv run python -m …`. Frontend installs honour `frontend/.npmrc` (legacy-peer-deps).

## Review Focus

1. **Differencing attack on twins:** a viewer compares the cards against the distribution to infer one aggregate-only person's outcome. Mitigated by the wider neighbourhood. Pinned in Task 1 by a test showing the distribution uses 20 neighbours, not the k cards.
2. **Token reuse or expiry:** a used or expired link must return 400 and set no cookie. A token from one email can't sign in another. Pinned in Task 5.
3. **Cross-account access:** account A must get 404 (not 403, to avoid leaking existence) when editing or deleting account B's events. Pinned in Task 7.
4. **Erasure completeness:** after `DELETE /api/me`, no event or person row remains for that account. Consent rows remain with `person_id NULL` and `withdrawn_at` set, and the person no longer appears in pathway counts or twins. Pinned in Task 8.
5. **Visibility downgrade:** switching public → aggregate_only must withdraw `public_campus_listing` and immediately remove the name from seniors lists and twin cards. Pinned in Task 6.

---

## File Structure

```
backend/app/
  config.py                       # + new settings (Task 4)
  models.py                       # + Account, LoginToken; Consent changes (Task 4)
  alembic/versions/0002_accounts.py
  privacy.py                      # min_cell_rows helper shared by pathway (Task 2)
  twins/service.py                # rank_candidates + public-only cards (Task 1)
  twins/evaluate.py               # uses rank_candidates (Task 1)
  pathway/service.py, schemas.py  # cohort_size None, hidden_rows (Task 2)
  auth/__init__.py, email.py, tokens.py, session.py, routes.py, deps.py   # Task 5
  security.py                     # Origin-check middleware (Task 5)
  profile/__init__.py, schemas.py, service.py, routes.py                   # Tasks 6–8
backend/tests/
  test_twins_privacy.py, test_pathway_privacy.py, test_accounts_model.py,
  test_auth.py, test_origin_guard.py, test_profile.py, test_timeline.py, test_data_rights.py
frontend/
  next.config.ts                  # /api rewrite (Task 9)
  lib/api.ts                      # server/client fetch split, new types (Tasks 3, 9)
  lib/session.ts                  # getMe() for server components (Task 9)
  app/login/page.tsx, app/me/page.tsx, components/SiteHeader.tsx,
  components/ProfileForm.tsx, components/TimelineEditor.tsx, components/DangerZone.tsx
  tests/*.test.tsx, e2e/profile.spec.ts
```

---

### Task 1: Twins privacy gate (public-only cards, neighbourhood distribution)

**Files:**
- Modify: `backend/app/twins/service.py`, `backend/app/twins/schemas.py`, `backend/app/twins/evaluate.py`
- Test: `backend/tests/test_twins_privacy.py` (new); update `test_twins_service.py`, `test_twins_api.py`, `test_twins_evaluate.py` where they assume aggregate_only cards

**Interfaces:**
- Consumes: the existing `_resolve_items` and snapshot/IDF logic in `twins/service.py`.
- Produces:
  - `rank_candidates(session, branch_id: int, s_ids: set[int], semester: int, exclude_person_id: int | None = None) -> list[RankedCandidate]`, all candidates with similarity > 0, sorted (sim desc, person_id asc). `RankedCandidate` is a frozen dataclass `(person_id: int, similarity: float, shared_ids: frozenset[int], public: bool)`.
  - `path_twins(...)` keeps its signature. `Twin.person_id` becomes `int` (never None), because only public people are cards. `TwinsResult` gains `neighbourhood: int | None`: the number of people the distribution was computed over, `None` when suppressed.
  - `DIST_NEIGHBOURHOOD = 20` constant in `twins/service.py`.
  - `evaluate_twins` predicts from the top-k of `rank_candidates` over **all** visibilities, using `latest_outcome_label`. It no longer reads `Twin.outcomes`.

- [ ] **Step 1: Write the failing tests** in `test_twins_privacy.py`:
  - `test_aggregate_only_never_a_card`: 6 candidates matching the student, 3 of them `aggregate_only`. Every returned twin has `person_id` set to a public person's id, and no aggregate person's id or display name appears in `model_dump_json()`.
  - `test_distribution_counts_aggregate_people`: 5 matching candidates, all `aggregate_only`, with label "Data Analyst". `twins == []`, `suppressed is False`, `outcome_distribution == {"Data Analyst": 5}`, `neighbourhood == 5`.
  - `test_distribution_uses_neighbourhood_not_cards`: 25 matching candidates (all public) and `k=5`. `len(twins) == 5`, `neighbourhood == 20`, and `sum(outcome_distribution.values()) == 20`.
  - `test_distribution_suppressed_below_k_min`: 4 matching candidates → `outcome_distribution is None`, `suppressed is True`, `neighbourhood is None`. Public twins (up to 4) are still returned.
- [ ] **Step 2:** Run `cd backend && uv run pytest tests/test_twins_privacy.py -v`. Expected: FAIL.
- [ ] **Step 3:** Extract `rank_candidates` from `path_twins`. Build cards from the first `k` public entries. Build the distribution from the first `DIST_NEIGHBOURHOOD` entries. Switch `evaluate.py` to `rank_candidates`.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: all PASS. Update older tests that asserted anonymous aggregate cards to assert their absence instead. Run `uv run python -m app.twins.evaluate --semester 6`. Update `docs/twins-eval.md` if the line changed, with the date 2026-11-28.
- [ ] **Step 5:** Commit `feat(privacy): public-only twin cards, neighbourhood distribution`.

### Task 2: Pathway privacy gate (min-cell rows, cohort size withheld below K)

**Files:**
- Create: `backend/app/privacy.py`
- Modify: `backend/app/pathway/service.py`, `backend/app/pathway/schemas.py`
- Test: `backend/tests/test_pathway_privacy.py` (new); update `test_pathway_service.py`, `test_pathway_api.py`

**Interfaces:**
- Produces:
  - `privacy.min_cell(rows: list[PatternRow], k_min: int) -> tuple[list[PatternRow], int]`, returning (rows with people ≥ k_min, number withheld).
  - `PathwayResult.cohort_size: int | None`.
  - New field `hidden_rows: dict[str, int]` keyed by list name (`courses`, `internships`, `skills`, `project_domains`, `entry_channels`, `company_segments`, `ppo_companies`).
  - `min_cell` applies **before** `top_n` truncation, so `top_n` counts only visible rows. `hidden_rows` counts all withheld rows.

- [ ] **Step 1: Write the failing tests**:
  - `test_cohort_size_none_below_k`: a cohort of 4 → `cohort_size is None`, `suppressed is True`.
  - `test_rows_below_k_withheld`: a cohort of 6 where course A has 5 people and course B has 2 → `courses` contains only A, and `hidden_rows["courses"] == 1`.
  - `test_ppo_companies_min_cell`: 6 people, 2 with a TCS PPO → `ppo_companies == []`, `hidden_rows["ppo_companies"] == 1`.
  - `test_top_n_counts_visible_rows`: 8 courses each with ≥5 people and `top_n=3` → 3 rows, and `hidden_rows["courses"] == 0`.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement `privacy.min_cell` and apply it in `_rows` and the channel/segment/ppo builders. Change the schema.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: all PASS. Revise the Phase 1 tests (`test_pathway_suppressed_at_four` now asserts `cohort_size is None`, and the share-rounding test uses rows ≥ K).
- [ ] **Step 5:** Commit `feat(privacy): min-cell pattern rows and withheld small cohorts`.

### Task 3: Frontend for the privacy gate

**Files:**
- Modify: `frontend/lib/api.ts` (types: `cohort_size: number | null`, `hidden_rows`, `Twin.person_id: number`, `TwinsResult.neighbourhood`), `frontend/app/roles/[roleKey]/page.tsx`, `frontend/components/PatternList.tsx`, `frontend/app/twins/page.tsx`
- Test: `frontend/tests/PatternList.test.tsx` (new), `frontend/tests/TwinsResults.test.tsx` (new, testing an extracted `components/TwinsResults.tsx`)

**Interfaces:**
- Produces:
  - `<PatternList title rows hidden />`: when `hidden > 0` it renders `"+ {hidden} more, each shared by fewer than 5 seniors"`.
  - `<TwinsResults result={TwinsResult} />`: cards (possibly fewer than 5), then the distribution titled `"Where {neighbourhood} similar seniors ended up"`, or, when suppressed, the text `"Not enough similar seniors yet to show where people like you ended up."`.

- [ ] **Step 1: Write the failing tests**:
  - PatternList with `hidden={2}` shows `"+ 2 more, each shared by fewer than 5 seniors"`. With `hidden={0}` it shows no such text.
  - TwinsResults with 2 twins and a suppressed result shows 2 `twin-card`s and the not-enough text, and contains no digits in the notice.
  - TwinsResults with `neighbourhood=20` shows `"Where 20 similar seniors ended up"`.
- [ ] **Step 2:** Run `cd frontend && npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement it. The role page headline uses `"Based on fewer than 5 seniors"` whenever `cohort_size === null`.
- [ ] **Step 4:** Run `npm test`, `npm run build`, then re-seed and run `npm run e2e`. Expected: all green. Adjust e2e only where the copy changed, and keep the 5-card assertion: the seed query must still yield 5 public twins.
- [ ] **Step 5:** Commit `feat(privacy): frontend for withheld rows and neighbourhood distribution`.

### Task 4: Accounts data model and migration

**Files:**
- Modify: `backend/app/models.py`, `backend/app/config.py`
- Create: `backend/alembic/versions/0002_accounts.py`
- Test: `backend/tests/test_accounts_model.py`

**Interfaces:**
- Produces:
  - `AccountRole(StrEnum)`: `member`, `staff`.
  - `Account(id, email: str unique (stored lower-case), role: AccountRole = member, person_id: int | None unique FK person ON DELETE SET NULL, created_at, last_login_at: datetime | None)`.
  - `LoginToken(id, email: str (index), token_hash: str(64) unique, created_at, expires_at, used_at: datetime | None)`.
  - `Consent` changes:
    - Add `account_id: int | None` FK account ON DELETE SET NULL (index).
    - Add `policy_version: str(32)` NOT NULL with server default `'2026-11-v1'`.
    - `person_id` becomes nullable, with FK ON DELETE SET NULL.
  - `ConsentPurpose(StrEnum)`: `profile_storage`, `public_campus_listing`. Enforce it with a CHECK on `consent.purpose`.
  - Settings fields as listed in Global Constraints.

- [ ] **Step 1: Write the failing tests**:
  - `test_account_email_unique_case_insensitive`: inserting `A@x.com` and then `a@x.com` raises `IntegrityError`. Implement this with a unique index on `lower(email)`.
  - `test_one_account_per_person`: two accounts with the same `person_id` raise `IntegrityError`.
  - `test_consent_purpose_checked`: purpose `"marketing"` raises `IntegrityError`.
  - `test_person_delete_keeps_consent`: deleting a person sets `consent.person_id` to NULL and keeps the row. Deleting an account sets `consent.account_id` to NULL and keeps the row.
- [ ] **Step 2:** Run `uv run pytest tests/test_accounts_model.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the models and a hand-checked migration 0002. Check that `uv run python -m alembic upgrade head` and `downgrade -1` round-trip on the dev DB.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: accounts, login tokens and consent ledger fields`.

### Task 5: Magic-link sign-in, session cookie, Origin guard

**Files:**
- Create: `backend/app/auth/{__init__,email,tokens,session,deps,routes}.py`, `backend/app/security.py`
- Modify: `backend/app/main.py`, `backend/pyproject.toml` (`uv add itsdangerous`), `.gitignore` (`backend/.outbox/`)
- Test: `backend/tests/test_auth.py`, `backend/tests/test_origin_guard.py`

**Interfaces:**
- Produces:
  - `email.EmailSender` Protocol `send(to: str, subject: str, body: str) -> None`. Implementations: `ConsoleEmailSender` (logs at INFO) and `FileEmailSender(outbox_dir)`, which writes `<utc-timestamp>-<sha8(to)>.json` containing `{to, subject, body}`. `get_email_sender()` is a FastAPI dependency that picks one from `settings.email_backend`.
  - `tokens.issue_token(session, email) -> str | None`: returns the raw token, or `None` if rate-limited. `tokens.consume_token(session, raw) -> str`: returns the email, or raises `InvalidToken` when the token is unknown, expired or used.
  - `session.encode(account_id: int) -> str`, `session.decode(cookie: str) -> int | None`.
  - `deps.current_account(request, session) -> Account`, which raises 401 `{"detail": "not signed in"}`. `deps.optional_account(...) -> Account | None`.
  - Routes:
    - `POST /api/auth/request-link {email: EmailStr}` → 202. The emailed link is `f"{settings.public_base_url}/api/auth/verify?token={raw}"`.
    - `GET /api/auth/verify?token=` → 303 to `/me`, setting the cookie. It creates the Account on first verify. The role is `staff` if the email is in `settings.admin_emails`. It sets `last_login_at`. A bad token → 400 `{"detail": "link invalid or expired"}`.
    - `POST /api/auth/logout` → 204, clearing the cookie.
    - `GET /api/me` → `{"account": {"email", "role"}, "person": PersonOut | null}`.
  - `security.OriginGuardMiddleware`: the rule in Global Constraints.

- [ ] **Step 1: Write the failing tests** (inject a recording `EmailSender` through `app.dependency_overrides[get_email_sender]`):
  - `test_request_link_always_202`: known and unknown emails both get 202 with an identical body.
  - `test_link_rate_limited`: two requests within 60 s → 2 × 202 but only 1 email sent.
  - `test_verify_sets_cookie_and_creates_account`: following the emailed link gives 303 to `/me`, a `legacy_session` cookie that is HttpOnly and SameSite=Lax, and an Account row with a lower-cased email.
  - `test_token_single_use`: second use → 400, with no Set-Cookie.
  - `test_token_expired`: freeze time by passing `now` into `consume_token`, or patch `tokens.utcnow`. At 16 minutes → 400.
  - `test_token_hash_only_stored`: `LoginToken.token_hash` ≠ raw token, and the raw token appears nowhere in the DB.
  - `test_me_requires_session` → 401. `test_me_after_login` → 200 with the email and `person: null`.
  - `test_tampered_cookie_rejected` → 401.
  - `test_admin_email_gets_staff_role`.
  - Origin guard tests: POST `/api/twins` with no cookie and no Origin → allowed (200). POST `/api/auth/logout` with a cookie and `Origin: https://evil.example` → 403 `{"detail": "bad origin"}`. Same with `Origin: http://localhost:3000` → 204.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement the auth package and middleware. Log a WARNING at startup if `secret_key` is the dev default.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(auth): magic-link sign-in with signed session cookie and origin guard`.

### Task 6: Profile creation and visibility consent

**Files:**
- Create: `backend/app/profile/{__init__,schemas,service,routes}.py`
- Test: `backend/tests/test_profile.py`

**Interfaces:**
- Consumes: `deps.current_account`, models.
- Produces:
  - `PersonOut(id, display_name, batch_year, branch_code, visibility)`.
  - `ProfileCreate(display_name: str 2..120, batch_year: int 1990..2035, branch_code: str, visibility: Visibility, consent_profile_storage: Literal[True], consent_public_listing: bool = False)`.
  - `POST /api/me/profile` → 201 PersonOut. It returns 409 if the account already has a person, and 422 if `visibility == public_campus` without `consent_public_listing`. It writes a `profile_storage` consent and, if public, a `public_campus_listing` consent, both with `account_id`, `person_id` and `policy_version`. It sets `claimed=True`.
  - `PATCH /api/me/profile {display_name?, visibility?, consent_public_listing?}` → PersonOut. Going to public requires `consent_public_listing: true` and writes a new consent row. Going to aggregate_only sets `withdrawn_at` on the active `public_campus_listing` consent.
  - `GET /api/me/consents` → list of `{purpose, policy_version, granted_at, withdrawn_at}`.
  - `GET /api/me` now returns `person` when it exists.

- [ ] **Step 1: Write the failing tests** (a signed-in client fixture `member_client`):
  - `test_create_profile_records_consents`: public profile → 201, two consent rows with `policy_version == "2026-11-v1"`.
  - `test_public_without_consent_422`.
  - `test_second_profile_409`.
  - `test_downgrade_withdraws_listing_consent_and_hides_name`: the person has a job as Data Analyst and 4 other public people share that role (cohort 5). Before the change, the pathway seniors include the name. After PATCH to aggregate_only, the listing consent has `withdrawn_at` set, the name is absent from the pathway result and from `path_twins` results, and the person still counts in `cohort_size == 5`.
  - `test_profile_endpoints_require_login` → 401.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(profile): self-service profile with purpose-specific consent`.

### Task 7: Timeline editor API

**Files:**
- Modify: `backend/app/profile/{schemas,service,routes}.py`
- Test: `backend/tests/test_timeline.py`

**Interfaces:**
- Consumes: `resolve_entity`, the kind mapping in Global Constraints.
- Produces:
  - `EventIn(kind: EventKind, name: str | None ≤120, org_name: str | None ≤120, title: str | None ≤200, semester: int | None 1..8, start_date: date | None, end_date: date | None, skills: list[str ≤60] ≤10, channel: Channel | None)`, validated:
    - `name` is required for every kind except `other_outcome`, where `title` is required.
    - `org_name` is required for `internship` and `job`.
    - `channel` is allowed only for `job`.
    - Outcome kinds must not set `semester`.
    - `end_date >= start_date`.
  - `EventOut(id, kind, name, org_name, title, semester, start_date, end_date, skills: list[str], channel, verification)`.
  - Endpoints:
    - `GET /api/me/events` → list ordered (semester nulls last, start_date, id).
    - `POST /api/me/events` → 201.
    - `PATCH /api/me/events/{id}` (full replace with EventIn) → 200, resetting verification to `self_reported`.
    - `DELETE /api/me/events/{id}` → 204.
    - Another account's event id → **404**. No profile → 409 `{"detail": "create your profile first"}`.

- [ ] **Step 1: Write the failing tests**:
  - `test_add_course_creates_entity_once`: adding "Machine Learning" twice (kind course) gives two events and one course entity.
  - `test_internship_sets_entity_and_org_company`.
  - `test_job_with_channel_ok_and_channel_on_course_422`.
  - `test_outcome_with_semester_422` and `test_other_outcome_requires_title`.
  - `test_edit_resets_verification`: set the event to `staff_verified` directly in the DB, PATCH it → `verification == "self_reported"`.
  - `test_cannot_touch_other_accounts_event`: PATCH and DELETE → 404, and the event is unchanged.
  - `test_skills_attached_to_project`: 3 skills → `EventSkill` rows, echoed back in `skills`.
  - `test_user_event_feeds_twins`: after a member adds a course at semester 4 and a job outcome, `path_twins` (semester 5, that course) can rank them.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(profile): timeline editor API`.

### Task 8: Data rights: export and erasure

**Files:**
- Modify: `backend/app/profile/{service,routes}.py`
- Test: `backend/tests/test_data_rights.py`

**Interfaces:**
- Produces:
  - `GET /api/me/export` → JSON `{account: {email, role, created_at}, person: PersonOut | null, events: EventOut[], consents: [...]}` with header `Content-Disposition: attachment; filename="legacy-export.json"`.
  - `DELETE /api/me` with body `{"confirm": "<account email>"}` → 204. A mismatched confirm → 422. It deletes the person's events (EventSkill cascades), the person and the account. It sets `withdrawn_at` on all of the account's open consents and keeps those rows, which then hold only `purpose`, `policy_version`, `granted_at` and `withdrawn_at` (both FKs go NULL on delete). It clears the session cookie. Login tokens for that email are deleted.

- [ ] **Step 1: Write the failing tests**:
  - `test_export_contains_everything`: export after a profile and 2 events → 2 events and ≥1 consent, and no other account's data.
  - `test_delete_requires_matching_confirm` → 422.
  - `test_delete_erases_person_and_events`: after the delete, no person, event or account rows for them, `GET /api/me` → 401, and the person is gone from pathway counts (cohort drops from 5 to 4 → `cohort_size is None`).
  - `test_delete_keeps_withdrawn_consents`: consent rows still exist, all with `withdrawn_at` set and with `person_id` and `account_id` NULL.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(profile): data export and erasure`.

### Task 9: Frontend session plumbing and sign-in page

**Files:**
- Modify: `frontend/next.config.ts`, `frontend/lib/api.ts`, `frontend/app/layout.tsx`
- Create: `frontend/lib/session.ts`, `frontend/app/login/page.tsx`, `frontend/components/SiteHeader.tsx`
- Test: `frontend/tests/LoginForm.test.tsx` (an extracted `components/LoginForm.tsx`)

**Interfaces:**
- Produces:
  - `next.config.ts` `rewrites()` maps `/api/:path*` → `${process.env.API_ORIGIN ?? "http://localhost:8000"}/api/:path*`.
  - `lib/api.ts`:
    - Client calls use relative `/api/...` with `credentials: "same-origin"`.
    - Server-component calls use `serverFetch(path, init)`, which reads `cookies()` from `next/headers` and forwards the `cookie` header to `API_ORIGIN` directly.
    - New functions: `requestLink(email)`, `logout()`, `getMe()` (server), plus types `Me`, `PersonOut`, `EventIn`, `EventOut`, `ConsentOut` mirroring the Pydantic models.
  - `/login`: an email form. On submit it shows `"Check your inbox — we sent a sign-in link to {email}. It expires in 15 minutes."` (and the same message for unknown emails).
  - `SiteHeader` (server component) shows "Sign in", or the email plus a "Sign out" button (a small client component calling `logout()` then `router.refresh()`).

- [ ] **Step 1: Write the failing tests**: LoginForm submits `requestLink` (mocked) and shows the exact confirmation copy. An empty or invalid email shows `"Enter a valid email address"` and doesn't call `requestLink`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement it. Existing pages keep working: role and twins pages switch to `serverFetch` / relative client calls.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: green. Report First Load JS for `/login`; it must be ≤150 kB.
- [ ] **Step 5:** Commit `feat(web): same-origin API proxy, sign-in page and session header`.

### Task 10: Frontend `/me`: profile, timeline editor, data rights

**Files:**
- Create: `frontend/app/me/page.tsx`, `frontend/components/{ProfileForm,TimelineEditor,DangerZone}.tsx`
- Test: `frontend/tests/{ProfileForm,TimelineEditor,DangerZone}.test.tsx`

**Interfaces:**
- Consumes: Task 9 api functions, plus new `createProfile`, `updateProfile`, `listEvents`, `addEvent`, `updateEvent`, `deleteEvent`, `exportData` (triggers a download), `deleteAccount(confirmEmail)`.
- Behaviour:
  - `/me` with no session → redirect to `/login`.
  - With no profile: `ProfileForm` shows two consent checkboxes with exact labels.
    - Required: `"Store my profile so juniors can learn from my path (required)"`.
    - Optional: `"Show my name on seniors lists and Path Twins (you can turn this off any time)"`.
    - Choosing "public" without the second box disables submit.
  - With a profile:
    - A visibility switch, using the same consent copy.
    - `TimelineEditor`: a list grouped by semester, then outcomes. An add/edit form whose fields change with `kind`, following the validation rules in Task 7. Inline errors are shown from 422 details.
    - `DangerZone`:
      - "Download my data" button.
      - "Delete my profile and data" button, which opens an inline confirmation requiring the user to type their email. The confirm button reads `Delete everything for {email}` and stays disabled until the text matches.

- [ ] **Step 1: Write the failing tests**:
  - ProfileForm: public without the listing consent → submit disabled. Aggregate with the required consent → submit enabled.
  - TimelineEditor: choosing kind "internship" shows the "Company" field. Choosing "other_outcome" hides "Name" and requires "Title". A semester field is not shown for job, higher_study or other_outcome.
  - DangerZone: the confirm button stays disabled until the typed email matches exactly.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement it, mobile-first: single column, inputs full-width, tap targets ≥44px.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: green. Report First Load JS for `/me`; it must be ≤150 kB.
- [ ] **Step 5:** Commit `feat(web): profile, timeline editor and data rights page`.

### Task 11: End-to-end: sign in → profile → timeline → erase

**Files:**
- Create: `frontend/e2e/profile.spec.ts`
- Modify: `frontend/playwright.config.ts` (API webServer env `EMAIL_BACKEND=file`, `EMAIL_OUTBOX_DIR=<abs path>` → `backend/.outbox-e2e`), `README.md` (Getting started: sign-in in dev reads the link from the API log, or from `backend/.outbox` with `EMAIL_BACKEND=file`)

**Interfaces:**
- Consumes: everything above. The e2e helper `latestLink(email)` reads the newest JSON in the outbox dir whose `to` matches and extracts the URL with `/https?:\/\/\S+\/api\/auth\/verify\?token=\S+/`.

- [ ] **Step 1: Write the failing e2e tests** (desktop + mobile projects; unique email per run, `e2e-${Date.now()}@example.test`):
  - The flow: sign in via `/login` → open the link → land on `/me` → create a public profile (CSE, 2024) → add the course "Machine Learning" at semester 5 → add job "Data Analyst" at TCS → reload, and both events are listed → download the data and assert it contains "Data Analyst" → delete with the typed email → redirected to `/` and the header shows "Sign in".
  - Mobile: `/login` and `/me` (after sign-in) have `scrollWidth <= 375`.
  - The existing smoke spec still passes.
- [ ] **Step 2:** Run `npm run e2e`. Expected: the new spec FAILS before wiring is finished, or passes once Tasks 9–10 are complete. In that case record that RED is not reproducible and explain why in the report.
- [ ] **Step 3:** Fix whatever the e2e exposes. Keep `backend/.outbox*` git-ignored.
- [ ] **Step 4:** Run backend `uv run pytest -q`, `npm test`, `npm run build`, and `npm run e2e` (both projects). Expected: all green.
- [ ] **Step 5:** Commit `test(e2e): sign-in, profile, timeline and erasure flow`.

---

## Phase 2a exit criteria
- All suites are green, and the Phase 1 smoke tests still pass.
- `docs/twins-eval.md` is re-recorded after Task 1.
- A short `docs/privacy.md` lists:
  - what is stored, and the purposes and policy version
  - k-anonymity rules (K_MIN = 5, min-cell rows, neighbourhood distribution)
  - how to export and erase data
  - that SMTP delivery and production `secret_key` are still to be configured before any deployment

  This is written as part of Task 11's README step.
- Before Phase 2b, the project owner decides:
  - whether JNNCE students have a Google Workspace domain (for college-restricted Google sign-in)
  - which email provider sends links in production
