# Phase 4: Pilot Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend tasks follow `/.ux-profile.md` ("The Legacy Ledger") and the existing staff-console patterns.

**Goal:** Make JNNCE Legacy pilot-ready on a college Linux server. This covers:
- hardened production config, request limits and working SMTP;
- department spreadsheet import;
- alumni invites with identity-checked claims;
- a staff pilot dashboard;
- a Docker Compose bundle with HTTPS and backups;
- handover docs.

**Architecture:**
- **Backend:** a new `app/pilot/` package (USN helpers, importer, invites + outbox worker, stats) on top of one migration (`0005_pilot`).
  - The existing claim flow gains a per-invite-type identity check and a staff approval queue.
  - The existing erase gains a USN suppression list.
- **Frontend:** the staff console gets four new sections, and the claim page gets a USN step and a pending state.
- **Deploy:** `deploy/` holds Compose (db, api, web, Caddy, backup). CI builds and smoke-tests it, because the dev machine cannot run Docker.

**Tech Stack:** The existing FastAPI / SQLAlchemy / Alembic / Postgres / Next.js 15 stack, plus:
- `openpyxl` (pure Python) for reading `.xlsx`;
- `python-multipart` for uploads, if not already installed;
- Docker Compose, Caddy 2 and `postgres:16`;
- GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-09-phase-4-pilot-launch-design.md` (approved 2026-12-09). Earlier specs and plans still bind: `docs/research-and-vision.md`, `docs/privacy.md`, and the Phase 1–3 plans.

## Global Constraints

- All earlier constraints and rulings still bind:
  - K_MIN = `settings.k_min` = 5;
  - only counted people (`privacy.counted_person()`) appear in aggregates;
  - aggregate_only people are never named;
  - safe vocabulary;
  - min-cell rows;
  - RC1–RC6;
  - `uv run python -m …`;
  - `app/_pgdriver.py` is not touched;
  - frontend `.npmrc` legacy-peer-deps, with vitest 3 / vite 6 pinned;
  - first-load JS ≤150 kB per route, with sigma only in /explore's async chunk;
  - `npm run check:slop` and `npm run check:contrast` stay green;
  - 375px with `scrollWidth ≤ 375`, tap targets ≥44px, visible focus rings, reduced motion;
  - no new `dangerouslySetInnerHTML`.
- Pilot scope is **CSE only** (branch code `CSE`).
- **Imported people:**
  - `origin = import`, `visibility = aggregate_only`, `claimed = false`;
  - their events have `verification = staff_verified`;
  - they are never named until they claim **and** opt in to `public_campus`.
- **USN and email** live only in `person_contact`. They:
  - are staff-only;
  - never appear in any public or member schema;
  - are deleted on erase.
- **Suppression:** every erase of a person with a `person_contact` row stores `HMAC-SHA256(secret_key, normalized_usn)` in `erased_usn`. The import skips matching rows as `"erased — skipped"`.
- **Claimed records are never overwritten** by re-import. Such rows report `"claimed — skipped"`.
- **Claim identity rules:**
  - email-mode link + matching account email (case-insensitive) → claimed at once;
  - email-mode link + mismatched email → pending;
  - shared-mode link → must also give the correct USN, and the claim is then pending;
  - wrong USN → `422 "That USN doesn't match this record."`.
  - Pending claims:
    - keep `visibility = aggregate_only`;
    - refuse a switch to `public_campus` with `409 "Your claim is waiting for staff approval."`.
- **Invites:**
  - plain-text email;
  - `invite_rate_per_minute = 20`, `invite_daily_cap = 300` (settings);
  - one sender at a time, through `pg_try_advisory_lock(424242)`;
  - send-time failures are stored, with no bounce processing.
- **`ENV=production` refuses to start** unless all of the following hold:
  - `secret_key` ≠ `"dev-insecure-change-me"` and is ≥32 chars;
  - `cookie_secure` is true;
  - `email_backend == "smtp"`, with `smtp_host` and `smtp_from` set;
  - `admin_emails` is non-empty;
  - `public_base_url` starts with `https://`;
  - `allowed_origins == [public_base_url]`.
- The seed command refuses to run when `ENV=production`.
- **Rate-limit response:** `429` with `{"detail": "Too many requests. Try again in a few minutes."}`.
- **Analytics:**
  - per-day counts of pathway and twins API calls only;
  - no user IDs, IPs or cookies;
  - `account.last_seen_at` is updated at most once per day.
- **Commits:** no attribution or co-author trailers.

## Review Focus

1. **A messy real spreadsheet:** mixed-case or spaced USNs, blank rows, Excel-formatted numbers (a batch year of `2022.0`), trailing spaces, a duplicate USN in one file, and an events row whose USN is missing. Expect a clear per-row error, never a 500, and nothing written on preview. Pinned in Task 3.
2. **Leaking department data:**
   - USN or email appearing in a member or public response (claim preview, `/api/me`, search, staff-only endpoints called by a member);
   - an erased person reappearing on re-import.

   Pinned in Tasks 3, 4 and 5.
3. **A forwarded WhatsApp link used by the wrong person:**
   - a correct link with the wrong USN is refused;
   - a correct USN only reaches pending;
   - the pending person never becomes public.

   Pinned in Task 5.
4. **Email flooding across workers:** two outbox drains running at once must not double-send or exceed the rate or daily cap. Pinned in Task 6.
5. **A production start-up with a dev default left in:** the app must refuse to start and name the setting. Pinned in Task 1.

---

## File Structure

```
backend/app/
  config.py                      # + env, invite_* settings, production_problems()
  ratelimit.py                   # in-process sliding-window limiter + FastAPI dependency (Task 1)
  models.py                      # + PersonContact, ErasedUsn, ImportBatch, ClaimRequest, InviteOutbox, DailyViewCount; LinkSendMode; Account.last_seen_at (Task 2)
  (backend/alembic/versions/0005_pilot.py — Task 2)
  pilot/__init__.py
  pilot/usn.py                   # normalize_usn, is_valid_usn, usn_hmac (Task 2)
  pilot/importer.py              # parse + validate + preview + commit (Task 3)
  pilot/import_routes.py         # staff import endpoints + template download (Task 3)
  pilot/templates/               # people.csv, events.csv, legacy-import-template.xlsx, sample-*.csv (Task 3)
  pilot/erase.py                 # staff erase of imported person; suppression helper (Task 4)
  pilot/invites.py               # queue, status rows, export, drain_outbox (Task 6)
  pilot/worker.py                # lifespan background loop (Task 6)
  pilot/invite_routes.py         # (Task 6)
  pilot/stats.py, stats_routes.py# view counter, last_seen, dashboard (Task 7)
  claims/service.py, routes.py, schemas.py   # identity rules, pending, staff queue (Task 5)
  profile/service.py             # erase adds suppression; pending blocks public_campus (Tasks 4–5)
  auth/deps.py                   # touch last_seen (Task 7)
  seed.py                        # refuse in production (Task 1)
backend/tests/test_prod_config.py, test_ratelimit.py, test_pilot_model.py, test_import.py,
  test_pilot_erase.py, test_claim_identity.py, test_invites.py, test_pilot_stats.py
frontend/
  lib/api.ts                     # pilot types + calls (Tasks 8–9)
  components/StaffImport.tsx, StaffInvites.tsx, PilotStats.tsx   (Task 8)
  components/StaffClaimRequests.tsx, ClaimForm.tsx (USN step, pending)  (Task 9)
  app/staff/page.tsx             # new sections (Tasks 8–9)
  tests/StaffImport.test.tsx, StaffInvites.test.tsx, PilotStats.test.tsx, StaffClaimRequests.test.tsx, ClaimForm.test.tsx
  e2e/pilot.spec.ts              # import → invite → claim (Task 11)
backend/Dockerfile, frontend/Dockerfile, frontend/next.config.ts (output standalone)   (Task 10)
deploy/compose.yml, Caddyfile, .env.example, backup.sh, README.md, RESTORE.md          (Task 10)
.github/workflows/deploy-smoke.yml                                                      (Task 10)
docs/pilot-runbook.md, docs/college-it-questions.md, docs/privacy.md, README.md        (Task 11)
```

---

### Task 1: Production config guard, seed refusal, request limits

**Files:**
- Modify: `backend/app/config.py`, `backend/app/main.py`, `backend/app/seed.py`, `backend/app/auth/routes.py`, `backend/app/search/routes.py`, `backend/app/claims/routes.py`, `backend/app/trust/routes.py` (vouch preview and confirm)
- Create: `backend/app/ratelimit.py`
- Test: `backend/tests/test_prod_config.py`, `backend/tests/test_ratelimit.py`

**Interfaces:**
- **Produces:**
  - `Settings.env: Literal["development","production"] = "development"`
  - `Settings.invite_rate_per_minute: int = 20`
  - `Settings.invite_daily_cap: int = 300`
  - `Settings.invite_worker_enabled: bool = False`
  - `production_problems(s: Settings) -> list[str]`, which returns human-readable setting names that fail the rules
  - `class RateLimiter(limit: int, window_seconds: int)` with `.hit(key: str) -> bool` (True = allowed) and `.reset() -> None`
  - `rate_limited(limiter: RateLimiter, key: Callable[[Request], str]) -> Depends`, which raises 429
  - module-level limiters: `LOGIN_PER_EMAIL` (5/3600), `LOGIN_PER_IP` (20/3600), `SEARCH_PER_IP` (60/60), `CLAIM_PER_IP` (20/600), `VOUCH_PER_IP` (20/600)
  - `client_ip(request) -> str`, which uses the first `X-Forwarded-For` hop when `settings.env == "production"` (behind Caddy) and `request.client.host` otherwise

- [ ] **Step 1: Write failing tests**

```python
# test_prod_config.py
def test_dev_defaults_fail_in_production():
    s = Settings(env="production")
    problems = production_problems(s)
    assert {"SECRET_KEY", "COOKIE_SECURE", "EMAIL_BACKEND", "ADMIN_EMAILS", "PUBLIC_BASE_URL"} <= set(problems)

def test_good_production_settings_pass():
    s = Settings(env="production", secret_key="x"*40, cookie_secure=True, email_backend="smtp",
                 smtp_host="smtp.jnnce.ac.in", smtp_from="legacy@jnnce.ac.in",
                 admin_emails=["tpo@jnnce.ac.in"], public_base_url="https://legacy.jnnce.ac.in",
                 allowed_origins=["https://legacy.jnnce.ac.in"])
    assert production_problems(s) == []

def test_create_app_refuses_bad_production(monkeypatch):
    monkeypatch.setattr(app.config.settings, "env", "production")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app()

def test_seed_refuses_in_production(monkeypatch):
    monkeypatch.setattr(app.config.settings, "env", "production")
    with pytest.raises(SystemExit):
        app.seed.main()
```

```python
# test_ratelimit.py
def test_limiter_blocks_after_limit():
    rl = RateLimiter(limit=2, window_seconds=60)
    assert rl.hit("a") and rl.hit("a") and not rl.hit("a") and rl.hit("b")

def test_login_link_rate_limited_per_email(client):
    for _ in range(5):
        assert client.post("/api/auth/request-link", json={"email": "x@example.com"}).status_code == 202
    r = client.post("/api/auth/request-link", json={"email": "x@example.com"})
    assert r.status_code == 429 and r.json()["detail"] == "Too many requests. Try again in a few minutes."

def test_search_rate_limited_per_ip(client): ...  # 61st call in a minute → 429
```

Use the existing request-link path and status code. Check `app/auth/routes.py` and keep whatever is there. An autouse fixture in `conftest.py` must reset every module-level limiter between tests.

- [ ] **Step 2: Run them and confirm they fail.** Run `cd backend && uv run python -m pytest -q tests/test_prod_config.py tests/test_ratelimit.py`. The expected failures are an ImportError and a missing attribute.
- [ ] **Step 3: Implement.**
  - `create_app()` calls `production_problems(settings)` and raises `RuntimeError("Refusing to start in production: " + ", ".join(problems))`.
  - The seed `main()` exits with a message when `env == "production"`.
  - `RateLimiter` keeps per-key deques of `time.monotonic()` behind a `threading.Lock`.
  - Attach the limiters as route dependencies:
    - magic-link request: both the per-email and the per-IP limiter;
    - `/api/search` and `/api/branches/{code}/top-entities`: the search limiter;
    - claim preview and confirm: the claim limiter;
    - vouch preview and confirm: the vouch limiter.
  - Production cookies are `Secure`: confirm the existing `cookie_secure` flag is the one used.
- [ ] **Step 4: Run the full backend suite.** Run `cd backend && uv run python -m pytest -q`. All tests must pass. Existing tests that hit a limited endpoint many times rely on the reset fixture.
- [ ] **Step 5: Commit** with message `feat(api): production config guard and request limits`.

### Task 2: Pilot data model and USN helpers

**Files:**
- Modify: `backend/app/models.py`
- Create: `backend/alembic/versions/0005_pilot.py`, `backend/app/pilot/__init__.py`, `backend/app/pilot/usn.py`
- Test: `backend/tests/test_pilot_model.py`

**Interfaces:**
- **Produces (models):**
  - `LinkSendMode(StrEnum)`: `email`, `shared`.
  - `SingleUseLink.send_mode: LinkSendMode | None`. It is null for vouch links and for Phase 2b claim links.
  - `PersonContact`: `person_id` is the PK and a FK to person with `ondelete CASCADE`. Fields: `branch_id`, `usn: str(20)`, `email: str(320) | None`, `created_at`, `updated_at`. Constraint: `UniqueConstraint(branch_id, usn)`.
  - `ErasedUsn`: `id`, `usn_hmac: str(64)` (unique), `erased_at`.
  - `ImportBatch`: `id`, `branch_id`, `account_id` (FK, `SET NULL`), `filename: str(255)`, `counts: JSON`, `created_at`.
  - `ClaimStatus(StrEnum)`: `pending`, `approved`, `rejected`.
  - `ClaimRequest`: `id`, `person_id` (FK `CASCADE`), `account_id` (FK `CASCADE`), `link_id` (FK `SET NULL`), `send_mode: LinkSendMode`, `usn_matched: bool`, `email_matched: bool`, `status: ClaimStatus`, `created_at`, `decided_at`, `decided_by_account_id` (FK `SET NULL`). It has a partial unique index on `person_id` where `status = 'pending'`.
  - `OutboxStatus(StrEnum)`: `queued`, `sent`, `failed`.
  - `InviteOutbox`: `id`, `person_id` (FK `CASCADE`), `to_email: str(320)`, `link_url: Text`, `status`, `attempts: int = 0`, `last_error: Text | None`, `created_at`, `sent_at`.
  - `Account.last_seen_at: datetime | None`.
  - `DailyViewCount`: `day: date`, `route: str(40)`, `count: int`. The PK is `(day, route)`.
- **Produces (`app/pilot/usn.py`):**
  - `normalize_usn(raw: str) -> str`: uppercase, with all whitespace removed.
  - `is_valid_usn(usn: str) -> bool`: matches `^[1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{3}$`.
  - `usn_hmac(usn: str) -> str`: hex HMAC-SHA256 keyed by `settings.secret_key` over `normalize_usn(usn)`.

- [ ] **Step 1: Write failing tests**

```python
def test_normalize_and_validate_usn():
    assert normalize_usn(" 4jn19 cs001 ") == "4JN19CS001"
    assert is_valid_usn("4JN19CS001") and not is_valid_usn("JN19CS001") and not is_valid_usn("4JN19CS01")

def test_usn_hmac_is_stable_and_not_plaintext():
    assert usn_hmac("4jn19cs001") == usn_hmac("4JN19CS001") and "4JN19CS001" not in usn_hmac("4JN19CS001")

def test_person_contact_unique_per_branch(session, cse_branch): ...  # second row same (branch, usn) → IntegrityError
def test_one_pending_claim_per_person(session, ...): ...              # second pending ClaimRequest → IntegrityError
def test_contact_deleted_with_person(session, ...): ...               # delete Person → PersonContact gone
```

- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_pilot_model.py`.
- [ ] **Step 3: Implement** the models and the `0005_pilot` migration, which needs a working downgrade. Then implement `usn.py`.
- [ ] **Step 4: Migrate and run the suite.** Run `uv run python -m alembic upgrade head && uv run python -m alembic downgrade -1 && uv run python -m alembic upgrade head`, then `uv run python -m pytest -q`. Everything must pass.
- [ ] **Step 5: Commit** with message `feat(db): pilot data model`.

### Task 3: Department import (parse, validate, preview, commit)

**Files:**
- Create: `backend/app/pilot/importer.py`, `backend/app/pilot/import_routes.py`, and `backend/app/pilot/templates/` with these files:
  - `people.csv` and `events.csv`: headers only;
  - `legacy-import-template.xlsx`: two sheets with headers and a "Read me" sheet;
  - `sample-people.csv` and `sample-events.csv`: about 12 fake people and about 20 events, with fake names and `example.com` emails.
- Modify: `backend/app/main.py` (include the router) and `backend/pyproject.toml` (add `openpyxl`, plus `python-multipart` if it isn't already pulled in).
- Test: `backend/tests/test_import.py`

**Interfaces:**
- **Consumes:**
  - `PersonContact`, `ErasedUsn`, `ImportBatch` and `usn.*` from Task 2;
  - the existing entity get-or-create by normalized key (`app/entities.py`; use whatever function the profile service uses for events);
  - `current_staff`.
- **Produces:**
  - `PEOPLE_COLUMNS = ["usn","name","email","batch_year","outcome","company","role","program","channel","segment","outcome_semester"]`
  - `EVENT_COLUMNS = ["usn","kind","name","company","domain","skills","semester"]`
  - `@dataclass RowError(sheet: str, row: int, column: str | None, message: str)`. `row` is the 1-based spreadsheet row, with the header as row 1.
  - `@dataclass ParsedFile(people: list[dict], events: list[dict], errors: list[RowError])`
  - `parse_upload(files: list[tuple[str, bytes]]) -> ParsedFile`. It accepts either one `.xlsx` (sheets `people`, `events`) or one or two `.csv` files named `*people*.csv` / `*events*.csv`. Limits: 2 MB per file and 5,000 rows per sheet.
  - `@dataclass ImportPreview(new: int, updated: int, unchanged: int, skipped_claimed: int, skipped_erased: int, errors: list[RowError], new_vocabulary: dict[str, list[str]])`
  - `preview_import(session, branch_code: str, parsed: ParsedFile) -> ImportPreview`. It writes nothing.
  - `commit_import(session, staff: Account, branch_code: str, parsed: ParsedFile, filename: str) -> ImportPreview`. It writes everything in one transaction, skips error rows, and records an `ImportBatch` with the counts.
- **Routes:**
  - `GET /api/staff/import/template/{name}`, where `name ∈ {legacy-import-template.xlsx, people.csv, events.csv, sample-people.csv, sample-events.csv}`. It returns a file download and gives 404 for anything else.
  - `POST /api/staff/import/preview`: multipart field `files`. Returns `ImportPreview` JSON.
  - `POST /api/staff/import/commit`: the same files, re-parsed and re-validated server-side (stateless). Returns `ImportPreview` JSON.
  - `GET /api/staff/import/batches`: the last 20 `ImportBatch` rows.

**Validation rules** (each failure is a `RowError` with exactly these messages):

| Condition | Message |
|---|---|
| Missing required cell | `"Required."` |
| Bad USN | `"Not a valid VTU USN (e.g. 4JN19CS001)."` |
| Duplicate USN in the file | `"Duplicate USN in this file (first seen on row N)."` |
| `batch_year` not an integer in 2000..current_year+4 | `"Batch year must be a year like 2022."` (accept `2022.0` from Excel) |
| Bad `outcome` | `"Use job, higher_studies or other."` |
| `outcome=job` without company/role | `"Company and role are needed for a job."` |
| `outcome=higher_studies` without program | `"Program is needed for higher studies."` |
| Bad `channel` | `"Use on_campus, off_campus, ppo or referral."` |
| Bad `segment` | `"Use service, product, gcc, startup, core, govt_psu or academia."` |
| Bad email | `"Not a valid email."` |
| Events row whose USN is in neither this file nor the DB | `"No person with this USN in the file or already imported."` |
| Bad event `kind` | `"Use internship, project, course, certification or honor."` |
| Semester not 1..8 | `"Semester must be 1–8."` |

Blank rows are ignored. Cells are stripped.

**Write rules:**
- A new USN creates a `Person` with `origin=import`, `visibility=aggregate_only` and `claimed=False`. It also creates a `PersonContact` and events with `verification=staff_verified`:
  - the outcome event: role → `entity_id` and company → `org_entity_id`; program → `entity_id`; `other` → `other_outcome` with no entity;
  - internship: company as the org entity;
  - project: `project_domain` from `domain`;
  - skills, split on `;`, go to EventSkill.
- An existing unclaimed import person has their import data replaced: name, batch, email, outcome and events.
- An existing claimed person counts as `skipped_claimed`, and nothing changes.
- A USN whose HMAC is in `ErasedUsn` counts as `skipped_erased`.
- `unchanged` means the incoming data equals the stored data.
- `new_vocabulary` lists, per kind, the entity names that don't exist yet.

- [ ] **Step 1: Write failing tests.** Fixtures build CSV and xlsx bytes in-memory with `openpyxl`.

```python
def test_preview_counts_and_writes_nothing(staff_client, session): ...   # 3 valid people → new=3; Person count unchanged after preview
def test_messy_rows_get_row_errors(staff_client):
    # " 4jn19cs001 " ok; "4JN19CS1" bad usn; batch "2022.0" ok; dup usn row 5; blank row ignored; events row unknown usn
    errs = {(e["sheet"], e["row"], e["message"]) for e in preview(...)["errors"]}
    assert ("people", 3, "Not a valid VTU USN (e.g. 4JN19CS001).") in errs
    assert ("people", 5, "Duplicate USN in this file (first seen on row 2).") in errs
    assert ("events", 4, "No person with this USN in the file or already imported.") in errs
def test_commit_creates_aggregate_only_unclaimed_staff_verified(...): ...
def test_job_maps_role_to_entity_and_company_to_org(...): ...
def test_reimport_is_idempotent(...): ...                 # second commit of same file → new=0, unchanged=N, no duplicate persons/events
def test_reimport_skips_claimed(...): ...                 # attach account + claimed=True → skipped_claimed=1, record untouched
def test_reimport_skips_erased_usn(...): ...              # ErasedUsn(usn_hmac(...)) present → skipped_erased=1, no person created
def test_xlsx_and_csv_give_same_result(...): ...
def test_member_cannot_import(member_client): ...         # 403/404 per existing staff-route convention
def test_template_downloads(staff_client): ...            # each name 200, unknown 404
def test_no_usn_or_email_in_public_responses(...): ...    # after import: /api/branches/CSE/roles, pathway, twins, search JSON contain neither a USN nor an imported email
```

- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_import.py`.
- [ ] **Step 3: Implement** the importer, the routes, the templates and the sample files. The xlsx is generated once by a small script that is not committed, and the resulting file is committed.
- [ ] **Step 4: Run the full backend suite.** Run `uv run python -m pytest -q`. Everything must pass.
- [ ] **Step 5: Commit** with message `feat(api): department spreadsheet import`.

### Task 4: Erase for imported people and the USN suppression list

**Files:**
- Create: `backend/app/pilot/erase.py`
- Modify: `backend/app/profile/service.py` (`erase_account`), the staff routes (add to `pilot/import_routes.py` or a small `pilot/erase_routes.py`), and `backend/app/main.py`
- Test: `backend/tests/test_pilot_erase.py`

**Interfaces:**
- **Consumes:** `PersonContact`, `ErasedUsn`, `usn_hmac`.
- **Produces:**
  - `suppress_person(session, person_id: int) -> None`. If a `PersonContact` exists, it inserts `ErasedUsn(usn_hmac=usn_hmac(contact.usn))`, ignoring a duplicate.
  - `erase_imported_person(session, staff: Account, person_id: int, confirm: str) -> None`. It refuses with `409 "This person has an account; they can erase it from their profile."` when an account is attached. It refuses with `422 "Type the person's name exactly to confirm."` unless `confirm.strip() == person.display_name`. Otherwise it suppresses, then deletes the events, event skills, outbox rows, claim requests, links and person; the contact row goes by cascade.
  - Route `POST /api/staff/people/{person_id}/erase` with body `{"confirm": str}`, returning 204.
  - `erase_account` calls `suppress_person` before deleting the person.

- [ ] **Step 1: Write failing tests**

```python
def test_staff_erase_removes_person_and_contact_and_suppresses(...): ...
def test_staff_erase_requires_exact_name(...): ...
def test_staff_erase_refuses_when_account_attached(...): ...
def test_self_erase_of_claimed_import_suppresses_usn(...): ...   # then re-import → skipped_erased=1
def test_erased_usn_table_holds_no_plaintext(...): ...
```

- [ ] **Step 2: Run and confirm failure** with `uv run python -m pytest -q tests/test_pilot_erase.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit** with message `feat(api): erase imported people with USN suppression`.

### Task 5: Claim identity by invite type, and the staff approval queue

**Files:**
- Modify: `backend/app/claims/service.py`, `backend/app/claims/routes.py`, `backend/app/claims/schemas.py`, `backend/app/profile/service.py` (block `public_campus` while pending), `backend/app/links.py` (store `send_mode`)
- Test: `backend/tests/test_claim_identity.py`. Keep `tests/test_claims.py` green.

**Interfaces:**
- **Consumes:** `LinkSendMode`, `ClaimRequest`, `ClaimStatus`, `PersonContact`, `normalize_usn`.
- **Produces:**
  - `issue_claim_link(session, staff, person_id, send_mode: LinkSendMode = LinkSendMode.shared) -> tuple[str, datetime]`. The existing staff route passes `shared`.
  - `preview()` adds `needs_usn: bool`, which is True when the link is `shared` and the person has a `PersonContact`. It must still never return USN or email.
  - `ClaimConfirmIn` adds `usn: str | None = None`.
  - `confirm(session, account, raw, visibility, consent_public_listing, usn: str | None) -> ClaimOutcome`, where `@dataclass ClaimOutcome(status: Literal["claimed","pending"], person: Person)`.
- **Behaviour of `confirm`:**
  - **No `PersonContact`:** the Phase 2b behaviour is unchanged → `claimed`.
  - **Email-mode link:**
    - `account.email == contact.email` (both normalized) → `claimed`;
    - otherwise → `pending`, with `email_matched=False`.
  - **Shared-mode link:**
    - missing or incorrect USN → `422 "That USN doesn't match this record."`. Wrong attempts go through `CLAIM_PER_IP`. The link is **not** consumed.
    - correct USN → `pending`, with `usn_matched=True`.
  - **On `pending`:**
    - the link is consumed;
    - `account.person_id = person.id`;
    - `person.claimed` stays False;
    - `person.visibility = aggregate_only`, whatever was requested;
    - only the `profile_storage` consent is recorded;
    - a `ClaimRequest(status=pending)` is created.
  - **Response:** `confirm` returns `{"status": "claimed"|"pending", "person": PersonOut}`. Update the route's response model.
- **Profile:** `update_profile` raises `ProfileError(409, "Your claim is waiting for staff approval.")` when the visibility becomes `public_campus` while a pending `ClaimRequest` exists for the person.
- **Staff queue:**
  - `GET /api/staff/claims?status=pending` returns `list[ClaimRequestOut]`. `ClaimRequestOut` has `id`, `person_id`, `display_name`, `batch_year`, `claimant_email`, `send_mode`, `usn_matched`, `email_matched` and `created_at`. This is a staff-only route, so the claimant email may appear.
  - `POST /api/staff/claims/{id}/approve` sets `status=approved`, `decided_*` and `person.claimed=True`, and returns 204.
  - `POST /api/staff/claims/{id}/reject` sets `status=rejected`, detaches the account (`account.person_id=None`) and leaves the person unclaimed and claimable again. Returns 204.
  - A decision on a non-pending request gives `409 "Already decided."`.

- [ ] **Step 1: Write failing tests**

```python
def test_email_invite_matching_email_claims_immediately(...): ...
def test_email_invite_other_email_goes_pending(...): ...
def test_shared_link_requires_correct_usn(...):
    assert confirm(usn=None).status_code == 422 and confirm(usn="4JN19CS999").json()["detail"] == "That USN doesn't match this record."
    assert confirm(usn=" 4jn19cs001 ").json()["status"] == "pending"     # normalized match
def test_wrong_usn_does_not_consume_link(...): ...
def test_pending_person_stays_aggregate_only_and_cannot_go_public(...): ...   # requested public_campus → stored aggregate_only; PATCH public → 409
def test_pending_person_never_named_publicly(...): ...                        # not in twins cards / role public holders
def test_staff_approve_then_member_can_go_public(...): ...
def test_staff_reject_detaches_account_and_person_is_claimable_again(...): ...
def test_preview_never_returns_usn_or_email(...): ...
def test_phase2b_claim_without_contact_unchanged(...): ...
def test_member_cannot_list_or_decide_claims(...): ...
```

- [ ] **Step 2: Run and confirm failure** with `uv run python -m pytest -q tests/test_claim_identity.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite.** Run `uv run python -m pytest -q`; everything must pass, including `test_claims.py` and `test_data_rights.py`.
- [ ] **Step 5: Commit** with message `feat(api): claim identity by invite type with staff approval`.

### Task 6: Invites, outbox and throttled sender

**Files:**
- Create: `backend/app/pilot/invites.py`, `backend/app/pilot/worker.py`, `backend/app/pilot/invite_routes.py`
- Modify: `backend/app/main.py` (router, plus a lifespan hook that starts the worker when `settings.invite_worker_enabled`)
- Test: `backend/tests/test_invites.py`

**Interfaces:**
- **Consumes:**
  - `issue_claim_link(..., send_mode=...)` from Task 5;
  - `InviteOutbox`, `PersonContact`, `ClaimRequest`;
  - `get_email_sender()`;
  - the settings from Task 1.
- **Produces:**
  - `InviteState = Literal["not_invited","queued","invited","failed","pending","claimed"]`. It is derived per person, in this priority order:
    1. claimed (`person.claimed`) → `claimed`;
    2. a pending `ClaimRequest` → `pending`;
    3. otherwise, from the latest outbox row: `queued`, `sent` → `invited`, or `failed`;
    4. no outbox row → `not_invited`.
  - `@dataclass InviteRow(person_id, display_name, batch_year, has_email: bool, state: InviteState, invited_at: datetime | None, attempts: int, last_error: str | None)`
  - `list_invites(session, branch_code: str, batch_year: int | None, state: InviteState | None) -> list[InviteRow]`
  - `queue_invites(session, staff, person_ids: list[int]) -> dict`, which returns `{"queued": n, "skipped_no_email": n, "skipped_claimed": n}`. It issues an email-mode claim link per person and inserts an `InviteOutbox(status=queued)`. A resend is the same call; a fresh link supersedes the old one.
  - `shared_link(session, staff, person_id) -> str`: a shared-mode link URL.
  - `export_links_csv(session, staff, branch_code, batch_year) -> str`: CSV `name,batch_year,link`, with one fresh shared-mode link per unclaimed person who has no pending claim.
  - `drain_outbox(session, sender, now: datetime) -> int`:
    - it first takes `pg_try_advisory_xact_lock(424242)` and returns 0 when another drain holds it;
    - it sends at most `min(invite_rate_per_minute, invite_daily_cap − sent_today)` queued rows, oldest first;
    - a success sets `sent` and `sent_at`;
    - an exception sets `failed`, `attempts += 1` and `last_error = str(e)[:500]`;
    - it returns the number sent.
  - `start_outbox_worker(app) -> None`: an asyncio task that calls `drain_outbox` in a thread every 60 s, with its own session, and is cancelled on shutdown.
- **Routes (staff):**
  - `GET /api/staff/invites?batch_year=&state=` → `list[InviteRow]`
  - `POST /api/staff/invites/send` with body `{"person_ids": [...]}` → the queue result
  - `POST /api/staff/invites/{person_id}/shared-link` → `{"url": str}`
  - `GET /api/staff/invites/export.csv?batch_year=` → `text/csv` with `Content-Disposition: attachment; filename="claim-links-<batch|all>.csv"`
- **Email copy** (exact):
  - Subject: `Your JNNCE Legacy record is ready to claim`
  - Body:

    ```
    Hi {name},

    JNNCE's CSE department has added your record (batch {batch_year}) to JNNCE Legacy, where juniors see the paths seniors took.

    Claim it to check the details, fix anything wrong and choose whether your name is shown. Until you do, you only count in anonymous totals.

    {link}

    The link works once and expires in {days} days. If this isn't you, ignore this email.
    ```

- [ ] **Step 1: Write failing tests**

```python
def test_queue_skips_no_email_and_claimed(...): ...
def test_drain_respects_rate_and_daily_cap(session, recorder):   # 25 queued, rate 20 → 20 sent; cap reached → 0 more today
def test_concurrent_drains_do_not_double_send(...):              # two sessions; second drain returns 0 while first holds the lock (use separate connections)
def test_send_failure_marked_failed_not_dropped(...): ...
def test_states_derived_in_priority_order(...): ...
def test_invite_email_link_is_email_mode(...): ...               # claiming with matching email → claimed
def test_export_csv_uses_shared_links_and_excludes_claimed(...): ...
def test_member_cannot_use_invite_routes(...): ...
def test_invite_email_body_exact(...): ...
```

- [ ] **Step 2: Run and confirm failure** with `uv run python -m pytest -q tests/test_invites.py`.
- [ ] **Step 3: Implement.** The worker stays off in tests because `invite_worker_enabled` defaults to False.
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit** with message `feat(api): alumni invites with throttled outbox`.

### Task 7: Pilot stats

**Files:**
- Create: `backend/app/pilot/stats.py`, `backend/app/pilot/stats_routes.py`
- Modify: `backend/app/auth/deps.py` (touch `last_seen_at`), `backend/app/pathway/routes.py` and `backend/app/twins/routes.py` (count views), `backend/app/main.py`
- Test: `backend/tests/test_pilot_stats.py`

**Interfaces:**
- **Produces:**
  - `count_view(session, route: Literal["pathway","twins"]) -> None`: an upsert that does `count += 1` on today's row.
  - `touch_last_seen(session, account) -> None`: it updates only when `last_seen_at` is null or falls on an earlier UTC date.
  - `GET /api/staff/pilot-stats` → `PilotStats` with `imported`, `invited` (people with ≥1 sent outbox row), `claimed`, `pending_claims`, `public_opt_ins` (claimed and `public_campus`), `signups_alumni`, `signups_students`, `signups_no_profile`, `weekly_active` (accounts with `last_seen_at` ≥ now − 7 days), `views_7d: {"pathway": int, "twins": int}`.
  - Alumni are accounts whose person has `batch_year <= current year`. Students are those with a later batch year.
  - Counting a view must never fail the request: wrap it so a stats error is logged and swallowed.

- [ ] **Step 1: Write failing tests:** counts after a fixture scenario (import 3, invite 2, claim 1, one student sign-up, two pathway calls); `last_seen_at` written at most once a day; a view-count failure doesn't break the pathway response; members get 403/404.
- [ ] **Step 2: Run and confirm failure** with `uv run python -m pytest -q tests/test_pilot_stats.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit** with message `feat(api): pilot stats`.

### Task 8: Staff console — Pilot dashboard, Import, Invites

**Files:**
- Create: `frontend/components/PilotStats.tsx`, `frontend/components/StaffImport.tsx`, `frontend/components/StaffInvites.tsx`
- Modify: `frontend/app/staff/page.tsx` (sections, in order: `00 — Pilot` dashboard, then the existing ones, then `04 — Import`, `05 — Invites`), `frontend/lib/api.ts`
- Test: `frontend/tests/PilotStats.test.tsx`, `frontend/tests/StaffImport.test.tsx`, `frontend/tests/StaffInvites.test.tsx`

**Interfaces:**
- **Consumes:** the routes from Tasks 3, 6 and 7, exactly as named there.
- **Produces:**
  - `lib/api.ts`:
    - types `ImportPreview`, `RowError`, `InviteRow`, `InviteState`, `PilotStats`;
    - functions `previewImport(files: File[])`, `commitImport(files: File[])`, `listInvites(params)`, `sendInvites(personIds)`, `sharedLink(personId)`, and `exportLinksUrl(batchYear?)`, which returns a string URL.
  - **StaffImport:**
    - template download links (the xlsx, plus "CSV instead" and "Sample with fake names");
    - a file input that accepts `.xlsx,.csv` with multiple files;
    - a **Preview** button. It shows the counts as Stat items, the errors in a table (Sheet · Row · Column · Problem), and "New names this import will add", grouped by kind.
    - **Import N rows** is disabled until a preview exists. After committing, it shows the result counts.
    - Errors use FormError/Field conventions, with no duplicate `role=alert`.
  - **StaffInvites:**
    - filters for batch and state;
    - a table with name, batch, a state Badge, invited date, and email yes/no;
    - row checkboxes plus "Select all eligible";
    - **Send email invites (N)**;
    - per row, **Copy link** (clipboard with a fallback, as StaffClaimLinks does);
    - **Download links (CSV)**;
    - failed rows show `last_error` and a **Retry**.
    - State labels: not invited / queued / invited / failed / awaiting approval / claimed.
  - **PilotStats:** a row of Stat items with the exact labels Imported · Invited · Claimed · Awaiting approval · Public · Alumni sign-ups · Student sign-ups · Active this week · Path views (7 days) · Twins searches (7 days).

- [ ] **Step 1: Write failing tests:**
  - preview renders the counts and row errors;
  - commit is disabled before preview;
  - send passes the selected ids;
  - copy link uses the clipboard;
  - the export link href;
  - the stats labels.
- [ ] **Step 2: Run them and confirm they fail.** Run `cd frontend && npx vitest run tests/StaffImport.test.tsx tests/StaffInvites.test.tsx tests/PilotStats.test.tsx`.
- [ ] **Step 3: Implement** within `/.ux-profile.md`. Tables must not overflow at 375px: wrap or stack rows on mobile, and keep tap targets ≥44px.
- [ ] **Step 4: Run the full frontend checks.** Run `npm test && npm run check:slop && npm run check:contrast && npm run build`. All must pass. Report first-load JS for /staff from the build output; it must be ≤150 kB.
- [ ] **Step 5: Commit** with message `feat(web): staff import, invites and pilot dashboard`.

### Task 9: Claim page USN step, pending state, staff claim approvals

**Files:**
- Modify: `frontend/components/ClaimForm.tsx`, `frontend/app/claim/page.tsx`, `frontend/app/staff/page.tsx` (section `06 — Claims awaiting approval`), `frontend/lib/api.ts`, and the `/me` profile UI (show the pending notice; disable the public option)
- Create: `frontend/components/StaffClaimRequests.tsx`
- Test: `frontend/tests/ClaimForm.test.tsx`, `frontend/tests/StaffClaimRequests.test.tsx`

**Interfaces:**
- **Consumes:** preview `needs_usn`, confirm `{status, person}`, the 422 USN message, the 409 pending message, and the staff claim routes from Task 5.
- **Produces:**
  - **ClaimForm:**
    - when `needs_usn`, it shows a Field labelled `Your USN`, with the hint `As on your VTU marks card, e.g. 4JN19CS001`;
    - the 422 detail shows as the field error;
    - on `pending`, it shows the heading `Almost there` and the body `The department will confirm this is you, usually within a few days. Until then your record counts in totals but your name isn't shown.`
  - **/me:**
    - while pending (a 409 from PATCH, or a `claim_pending: true` flag; add `claim_pending: bool` to the `/api/me` response in Task 5's scope if it's missing), it shows a notice with the same wording as above;
    - the public visibility option is disabled, with the reason given.
  - **StaffClaimRequests:**
    - a list of pending requests showing name, batch, claimant email, how invited (Email / Shared link), and a check result (`Email matches`, `Email differs`, `USN matched`);
    - **Approve** acts directly;
    - **Reject** uses the InlineConfirm with `subject={name}`.

- [ ] **Step 1: Write failing tests:**
  - the USN field shows only when needed;
  - the 422 appears on the field;
  - the pending copy is exact;
  - approve and reject call the right routes;
  - reject needs a confirm.
- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run tests/ClaimForm.test.tsx tests/StaffClaimRequests.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full frontend checks.** Run `npm test && npm run check:slop && npm run check:contrast && npm run build`. All must pass. Update any `e2e/` claim specs that relied on the old confirm response shape.
- [ ] **Step 5: Commit** with message `feat(web): claim identity step and staff approvals`.

### Task 10: Deployment bundle and CI smoke test

**Files:**
- Create:
  - `backend/Dockerfile`
  - `frontend/Dockerfile`
  - `deploy/compose.yml`
  - `deploy/Caddyfile`
  - `deploy/.env.example`
  - `deploy/backup.sh`
  - `deploy/README.md`
  - `deploy/RESTORE.md`
  - `.github/workflows/deploy-smoke.yml`
  - `.dockerignore` files
- Modify: `frontend/next.config.ts` (add `output: "standalone"`; keep `testProxy` exactly as it is)

**Decisions:**
- **`backend/Dockerfile`:**
  - base `python:3.12-slim`, with uv copied from `ghcr.io/astral-sh/uv`;
  - `uv sync --frozen --no-dev`;
  - the entrypoint runs `python -m alembic upgrade head`, then `python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips="*"`;
  - it runs as a non-root user.
- **`frontend/Dockerfile`:**
  - multi-stage `node:20-alpine`;
  - `npm ci` honours `.npmrc`;
  - `npm run build`, then the standalone `server.js` on port 3000;
  - runs as non-root;
  - `API_ORIGIN=http://api:8000` at runtime, for server-side fetches.
- **`deploy/compose.yml`:**
  - `db`: `postgres:16-alpine`, volume `pgdata`, no published ports, with a healthcheck;
  - `api`: depends on a healthy db, `env_file: .env`, `ENV=production`, `INVITE_WORKER_ENABLED=true`;
  - `web`
  - `proxy`: `caddy:2-alpine`, publishing 80 and 443, with volumes `caddy_data` and `caddy_config`;
  - `backup`: `postgres:16-alpine`, running `backup.sh` in a loop. It runs `pg_dump -Fc` daily at 02:00 server time into `${BACKUP_DIR:-./backups}`, deletes files older than 14 days and logs each run.
- **`deploy/Caddyfile`:**
  - `{$SITE_ADDRESS}`;
  - `handle /api/*` → `reverse_proxy api:8000`;
  - `handle` → `reverse_proxy web:3000`;
  - `encode gzip zstd`;
  - headers `Strict-Transport-Security "max-age=31536000"`, `X-Content-Type-Options nosniff`, `Referrer-Policy strict-origin-when-cross-origin`, `X-Frame-Options DENY`, `Permissions-Policy "camera=(), microphone=(), geolocation=()"`;
  - CI sets `SITE_ADDRESS=:80`, which serves HTTP only, with no certificate.
- **`deploy/.env.example`:** every setting, each with a one-line comment: `SITE_ADDRESS`, `PUBLIC_BASE_URL`, `ALLOWED_ORIGINS`, `SECRET_KEY` (with a generation command), `POSTGRES_PASSWORD`, `DATABASE_URL`, `ADMIN_EMAILS`, `EMAIL_BACKEND=smtp`, `SMTP_*`, `INVITE_RATE_PER_MINUTE`, `INVITE_DAILY_CAP`, `BACKUP_DIR` and `COOKIE_SECURE=true`.
- **CI (`deploy-smoke.yml`)** runs on push and on PRs to main. Steps:
  1. Write a test `.env` with valid production values: an https `PUBLIC_BASE_URL`, smtp settings pointing at a dummy host, and `SITE_ADDRESS=:80`. `COOKIE_SECURE=true` is fine for this probe.
  2. `docker compose -f deploy/compose.yml up -d --build --wait`.
  3. `curl -fsS http://localhost/api/health` must return `{"status":"ok","db":"ok"}`, and `curl -fsS http://localhost/` must return HTML containing `JNNCE Legacy`.
  4. Run `backup.sh` once and assert that a dump file exists.
  5. Restore it into a fresh `postgres:16-alpine` container with `pg_restore`.
  6. Assert that the `alembic_version` table exists in the restored database.
  7. `docker compose down -v`.
- **`deploy/README.md`** covers, in order:
  1. Prerequisites.
  2. Clone.
  3. `cp .env.example .env` and fill it in.
  4. `docker compose up -d --build`.
  5. Make sure the first staff email is in `ADMIN_EMAILS`, then sign in.
  6. Update.
  7. Logs (`docker compose logs -f api`).
  8. Backups location.
  9. Troubleshooting: HTTPS not issued (DNS and ports), emails not arriving (SMTP and SPF), refusal-to-start messages.
- **`deploy/RESTORE.md`:** exact restore commands, plus "test a restore once a term".

- [ ] **Step 1: Write the files.**
- [ ] **Step 2: Check the frontend build locally.** Run `cd frontend && npm run build`; it must pass, and `.next/standalone/server.js` must exist. Docker can't run on the dev machine, so locally only validate the YAML, for example `uv run python -c "import yaml,sys;yaml.safe_load(open('deploy/compose.yml'))"` (add `pyyaml` as a dev dependency if needed).
- [ ] **Step 3: Push the branch and let CI run `deploy-smoke`.** It must go green. Paste the workflow run URL and its key log lines into the report. If CI fails, fix and push again.
- [ ] **Step 4: Commit** with message `build: Docker Compose deployment for the college server`. Commit before Step 3's push, and make follow-up fix commits as needed.

### Task 11: Pilot e2e, runbook, IT questions, privacy

**Files:**
- Create: `frontend/e2e/pilot.spec.ts`, `docs/pilot-runbook.md`, `docs/college-it-questions.md`
- Modify: `docs/privacy.md`, `README.md`

**What to deliver:**
- **`pilot.spec.ts`** (desktop project):
  1. Staff signs in, uploads `backend/app/pilot/templates/sample-people.csv` and `sample-events.csv`, previews (no errors) and commits.
  2. Staff opens Invites, copies a shared link for one person, and sends an email invite to another.
  3. Read the email-mode link from the file outbox, as the existing e2e helpers do.
  4. A member with the matching email claims it, and sees their record claimed.
  5. A second member opens the shared link, gives a wrong USN and sees the exact error, then the right USN and sees `Almost there`.
  6. Staff approves the claim.
  7. That member can now choose public.
  8. The Pilot dashboard shows Claimed ≥ 2.

  It must also run axe on the staff page with no serious or critical issues.
- **`docs/pilot-runbook.md`**, for department staff, in plain steps:
  1. Prepare the spreadsheet: the template, the columns table, and common mistakes.
  2. Import: preview, fix, import.
  3. Check that role pages show data.
  4. Send invites in batches of about 50, and use WhatsApp links for people without email.
  5. Approve claims.
  6. Watch the dashboard.
  7. Handle an erase request: who asks, where to click, and that the person won't come back on re-import.
  8. What to do if emails aren't arriving.
- **`docs/college-it-questions.md`**: one table (Question · Why we need it · Default we assumed). It covers:
  - OS and Docker Engine with the Compose plugin;
  - a DNS name under `jnnce.ac.in`;
  - inbound 80/443;
  - outbound SMTP: host, port, auth, sender address, and rate limits;
  - SPF/DKIM for the sender domain;
  - disk space for the DB and 14 days of backups;
  - where backups are copied off-server;
  - who has SSH and sudo;
  - the patching schedule;
  - an uptime or maintenance window.
- **`docs/privacy.md`:** a new section, "Department-supplied data (pilot)". It covers:
  - the purpose;
  - USN and email are staff-only;
  - imported people are aggregate-only until they claim and opt in;
  - claim identity checks;
  - erase for unclaimed people via staff, and the USN suppression list (a keyed hash, not the USN);
  - invites are plain-text and have no tracking;
  - analytics are counts only, with no IDs or IPs;
  - data lives on the JNNCE college server.
- **`README.md`:** a Deployment section that points to `deploy/README.md`, and a Pilot section that points to the runbook.

- [ ] **Step 1: Write `pilot.spec.ts`. Re-seed, then run it.** Run `cd frontend && npx playwright test e2e/pilot.spec.ts --project=desktop`. Fix what it exposes.
- [ ] **Step 2: Write the docs.**
- [ ] **Step 3: Run everything and confirm it all passes:**
  - `cd backend && uv run python -m pytest -q`
  - `cd frontend && npm test && npm run check:contrast && npm run check:slop && npx tsc --noEmit && npm run build` (paste the route table)
  - `npm run e2e`
  - `npm run e2e:pwa`
  - the CI `deploy-smoke` run
- [ ] **Step 4: Commit** with message `test(e2e): pilot flow; docs: runbook, IT questions, privacy`.

---

## Phase 4 exit criteria

- All suites pass: pytest, vitest, contrast, slop, tsc, build budgets, e2e including `pilot.spec`, PWA e2e, and CI `deploy-smoke`.
- The college IT team can install from `deploy/README.md`, given answers to `docs/college-it-questions.md`.
- Department staff can import, invite and approve, following `docs/pilot-runbook.md`.
- **Deferred to the next phase:**
  - record-level Trust Ladder badges and per-event vouching;
  - proof uploads;
  - the report-a-record flow;
  - the proctor mentee view and saved roadmaps;
  - the RC6 rounding decision;
  - multi-branch support.
