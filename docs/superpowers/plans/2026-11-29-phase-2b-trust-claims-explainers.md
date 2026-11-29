# Phase 2b: Trust-Gated Counting, Vouching, Claim Links, Role Explainers, Kannada & PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop fake self-service accounts from defeating the 5-person rule or poisoning pathways. A self-service profile counts toward any statistic only after a trusted batchmate or a staff member vouches for it. The plan also covers:
- department claim links for pre-loaded records
- senior-written "a day in this job" role explainers with staff moderation
- names in Kannada and other scripts
- an installable, offline-friendly app shell
- an SMTP email sender, shipped switched off

**Owner decisions (2026-11-29):**
- No college Google Workspace domain is confirmed, so Google sign-in is out of scope and trust comes from vouching.
- The production email provider is undecided, so build SMTP behind `email_backend="smtp"`, default stays `console`.
- No Claude resume extraction yet.

**Architecture:**
- **Counted people.** One SQL predicate, `counted_person()` in `app/privacy.py`, defines who may count. It is applied everywhere people are aggregated or ranked: pathway cohorts, the roles list, twins candidates and the evaluation harness. Uncounted people stay invisible to everyone else but still see and edit their own data.
- **Vouching** uses single-use links the profile owner shares, e.g. on WhatsApp, so there is no people directory and no name search.
- **Staff actions** sit under `/api/staff/*`, guarded by `AccountRole.staff`.
- **Frontend** gets new client pages `/vouch`, `/claim` and `/staff`. The role page gains explainers.

**Tech Stack:** Same as Phase 2a. Stdlib `smtplib` and `unicodedata`. Next.js `app/manifest.ts` plus a hand-written `public/sw.js`. No new services.

**Spec:**
- `docs/research-and-vision.md`: §2.3, §3 ★5/★7 Trust Ladder, ★13 role explainers, §5 mobile-first.
- `docs/privacy.md`: the "Before any deployment" list this phase partly closes.
- Phase 2a plan, whose Global Constraints still bind.

## Global Constraints

- All Phase 1 and Phase 2a constraints and rulings still bind:
  - K_MIN = `settings.k_min` = 5.
  - Distinct-people counts.
  - Public-only twin cards.
  - A neighbourhood of 20, with the hidden-remainder guard and min-celled labels ("Other paths").
  - Min-cell pathway rows.
  - Roles listed only if ≥ K_MIN people or ≥1 public holder.
  - Two-step sign-in with the token in the URL fragment.
  - Origin guard.
  - Consent purposes `profile_storage` and `public_campus_listing`, policy version.
  - 18+ attestation.
  - `uv run python -m …`; `app/_pgdriver.py` is left alone.
- `Person.origin` ∈ {`seed`, `import`, `self_service`}. Existing rows migrate to `seed`, and profiles created through `/api/me/profile` are `self_service`.
- **Counted person**, the only people included in any aggregate, ranking, roles list, cohort or evaluation. A person is counted when any of these holds:
  - `origin != self_service`
  - `verified_at IS NOT NULL` (staff)
  - there is an active vouch whose voucher is themselves `origin != self_service` or has `verified_at IS NOT NULL`. Vouches are one level deep, so a chain of fakes can't vouch each other in.
- Vouch rules:
  - The voucher must be **base-trusted** (`origin != self_service` or `verified_at IS NOT NULL`; being counted only through a vouch isn't enough), in the same branch, with `|batch_year difference| ≤ 1`, and not the vouchee.
  - At most **10 active vouches given** per voucher.
  - Vouch links: `secrets.token_urlsafe(32)`, stored as SHA-256 hex, valid for **7 days**, single use, created only by the vouchee's own account, at most **3 unused links** per person at once.
- Claim links:
  - Created by staff for a person with `origin ∈ {seed, import}` that no account owns.
  - Same token rules, valid for **14 days**, single use.
  - Claiming requires `consent_profile_storage: true` and `confirm_adult: true`. Optional `consent_public_listing`, with the same rules as profile creation.
  - The claiming account must have no person.
  - On claim the person's visibility becomes the chosen value and consents are recorded.
- Role explainers:
  - `body` is 80–1500 characters after strip.
  - Status ∈ {`pending`, `published`, `rejected`}.
  - The author must be counted and hold a job event for that role.
  - At most one non-rejected explainer per (author, role).
  - Only `published` ones are public, shown with the author's display name if `public_campus`, else `"A {batch_year} graduate"`.
  - Staff moderate them.
- Staff endpoints:
  - Require an account with `role == staff` (403 `{"detail": "staff only"}` otherwise).
  - Mutations are Origin-guarded through the existing `/api/` rules, because they carry the session cookie.
  - Staff lists may show self-service people's email and name: that is the verification purpose, and privacy.md must say so.
- `normalize_key` becomes Unicode-aware:
  - NFKC, then `casefold()`.
  - Keep characters whose `unicodedata.category` starts with `L`, `M` or `N`; every other run becomes `-`; strip `-`.
  - Special cases `c++`→`cpp` and `c#`→`csharp` are kept. ASCII results must be byte-identical to today's, so existing keys don't change.
- Email: `email_backend` ∈ {`console`, `file`, `smtp`}. SMTP settings:
  - `smtp_host`, `smtp_port = 587`, `smtp_username`, `smtp_password`, `smtp_from`, `smtp_starttls = True`.
  - Startup **error** (refuse to start) if `email_backend == "smtp"` and `smtp_host` or `smtp_from` is empty.
- PWA:
  - The service worker caches only the app shell (`/`, `/offline`, static assets under `/_next/static/`, icons).
  - It **never** caches any `/api/` response or `/me`, `/staff`, `/vouch`, `/claim`.
  - Navigation falls back to `/offline` when the network fails.
- Mobile-first: every new page renders at 375px with `scrollWidth <= 375`. First Load JS ≤ 150 kB per page.

## Review Focus

1. **A fake-account K attack.** 4 self-service throwaway accounts share role X with 1 real counted person. The roles list, pathway rows, twins and the distribution must behave exactly as if those 4 don't exist. Pinned in Task 3.
2. **Vouch-chain laundering.** A self-service account vouched for by another uncounted self-service account stays uncounted. A counted voucher whose own counted status was only via a vouch can't vouch. Pinned in Tasks 3–4.
3. **Claim hijack.** A claim link can't be used by an account that already owns a person. It can't claim a self-service person or one already claimed. It can be used only once. Pinned in Task 6.
4. **Explainer leakage.** A pending or rejected explainer, or one by an aggregate_only author, must never show a name or appear publicly before publication. Pinned in Task 7.
5. **Unicode keys.** Existing ASCII keys are unchanged. "ಕನ್ನಡ" and "ಯಂತ್ರ ಕಲಿಕೆ" are accepted and stable. Mixed "Machine Learning ಯಂತ್ರ" is one key. Pinned in Task 1.

---

## File Structure

```
backend/app/
  entities.py                     # Unicode normalize_key (Task 1)
  models.py                       # Person.origin, Person.verified_at, Vouch, VouchLink, ClaimLink, RoleExplainer (Task 2)
  alembic/versions/0004_trust.py  # Task 2
  privacy.py                      # + counted_person() predicate (Task 3)
  pathway/service.py, twins/service.py, twins/evaluate.py   # apply counted_person (Task 3)
  links.py                        # shared single-use link helpers (issue/peek/consume) (Task 4)
  trust/__init__.py, schemas.py, service.py, routes.py      # vouch links + staff people API (Tasks 4–5)
  claims/__init__.py, schemas.py, service.py, routes.py     # claim links (Task 6)
  explainers/__init__.py, schemas.py, service.py, routes.py # role explainers (Task 7)
  auth/deps.py                    # + current_staff (Task 5)
  auth/email.py, config.py        # SMTP sender (Task 8)
backend/tests/
  test_unicode_keys.py, test_trust_model.py, test_counted.py, test_vouch.py,
  test_staff.py, test_claims.py, test_explainers.py, test_smtp.py
frontend/
  app/vouch/page.tsx, app/claim/page.tsx, app/staff/page.tsx, app/offline/page.tsx, app/manifest.ts
  components/{TrustStatus,VouchConfirm,ClaimForm,StaffPeople,StaffExplainers,StaffClaimLinks,ExplainerList,ExplainerForm,RegisterSW}.tsx
  public/sw.js, public/icons/icon-192.png, public/icons/icon-512.png
  tests/*.test.tsx, e2e/trust.spec.ts, e2e/pwa.spec.ts
docs/privacy.md                   # updated (Task 11)
```

---

### Task 1: Unicode-aware entity keys

**Files:** Modify `backend/app/entities.py`. Test: `backend/tests/test_unicode_keys.py`. Update `docs/privacy.md` "Known limitations": remove the Latin-only line.

**Interfaces:** `normalize_key(raw: str) -> str`, same signature and same `ValueError` on an empty result. The algorithm is the one in Global Constraints.

- [ ] **Step 1: Write the failing tests**:
  - `test_ascii_keys_unchanged`: for every `(entity.kind, entity.name)` produced by `seed_demo(session)`, `normalize_key(name) == entity.key`. This guards existing data. Also `normalize_key("C++") == "cpp"`, `normalize_key("Node.js") == "node-js"`, `normalize_key("Machine  Learning ") == "machine-learning"`.
  - `test_kannada_kept`: `normalize_key("ಕನ್ನಡ") == "ಕನ್ನಡ"`, `normalize_key(" ಯಂತ್ರ  ಕಲಿಕೆ ") == "ಯಂತ್ರ-ಕಲಿಕೆ"`, and `normalize_key("Machine Learning ಯಂತ್ರ") == "machine-learning-ಯಂತ್ರ"`.
  - `test_nfkc_casefold`: `normalize_key("ＭＬ") == "ml"` (full-width) and `normalize_key("STRASSE") == normalize_key("straße")`.
  - `test_punctuation_only_still_raises`: `"!!!"` and `"—"` raise `ValueError`.
  - `test_timeline_accepts_kannada_course`: a signed-in member POSTs course `"ಕನ್ನಡ"` → 201.
- [ ] **Step 2:** Run `cd backend && uv run python -m pytest tests/test_unicode_keys.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement it with a character loop over `unicodedata.normalize("NFKC", raw).casefold()`.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: unicode-aware entity keys (Kannada and other scripts)`.

### Task 2: Trust data model and migration

**Files:** Modify `backend/app/models.py`, `backend/app/seed.py` (`origin=seed`), `backend/app/profile/service.py` (`create_profile` sets `origin=self_service`). Create `backend/alembic/versions/0004_trust.py`. Test: `backend/tests/test_trust_model.py`.

**Interfaces (Produces):**
- `PersonOrigin(StrEnum)`: `seed`, `import`, `self_service`.
- `Person.origin: PersonOrigin` (NOT NULL, server default `'self_service'`; the migration sets existing rows to `'seed'`).
- `Person.verified_at: datetime | None`.
- `Person.verified_by_account_id: int | None`, FK account ON DELETE SET NULL.
- `Vouch(id, voucher_person_id FK person ON DELETE CASCADE, vouchee_person_id FK person ON DELETE CASCADE, created_at, withdrawn_at: datetime | None)`, with a partial unique index on (voucher, vouchee) WHERE withdrawn_at IS NULL and a CHECK voucher ≠ vouchee.
- `LinkPurpose(StrEnum)`: `vouch`, `claim`.
- `SingleUseLink(id, purpose: LinkPurpose, token_hash str64 unique, person_id FK person ON DELETE CASCADE, created_by_account_id FK account ON DELETE SET NULL, created_at, expires_at, used_at: datetime | None, used_by_account_id FK account ON DELETE SET NULL)`.
- `ExplainerStatus(StrEnum)`: `pending`, `published`, `rejected`.
- `RoleExplainer(id, role_entity_id FK entity, author_person_id FK person ON DELETE CASCADE, body Text, status = pending, created_at, decided_at: datetime | None, decided_by_account_id FK account ON DELETE SET NULL)`, with a partial unique index (author_person_id, role_entity_id) WHERE status != 'rejected'.

- [ ] **Step 1: Write the failing tests**:
  - `test_existing_people_are_seed`: after `seed_demo`, every person has `origin == "seed"`.
  - `test_self_service_origin`: POST `/api/me/profile` → that person has `origin == "self_service"` and `verified_at is None`.
  - `test_vouch_self_rejected` → IntegrityError.
  - `test_one_active_vouch_per_pair`: a second active vouch → IntegrityError. After withdrawing the first, a new one is OK.
  - `test_one_live_explainer_per_author_role`: a second pending explainer → IntegrityError. Rejected then new → OK.
- [ ] **Step 2:** Run `uv run python -m pytest tests/test_trust_model.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the models and hand-checked migration 0004. Round-trip `upgrade` → `downgrade -1` → `upgrade` on the dev DB, then re-seed.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: trust model (person origin, verification, vouches, single-use links, role explainers)`.

### Task 3: Counted-person predicate everywhere

**Files:** Modify `backend/app/privacy.py`, `backend/app/pathway/service.py` (`_cohort_stmt`, `_role_hidden`, `list_roles`, the seniors query), `backend/app/twins/service.py` (`_rank` candidate query), `backend/app/twins/evaluate.py` (graduates query). Test: `backend/tests/test_counted.py`.

**Interfaces:** `privacy.counted_person() -> ColumnElement[bool]`, a SQLAlchemy boolean expression over `Person` implementing the Global Constraints definition with a correlated EXISTS on `Vouch` joined to the voucher `Person` alias. Every query that selects people for aggregation, ranking or listing adds `.where(counted_person())`.

- [ ] **Step 1: Write the failing tests**:
  - `test_fake_accounts_do_not_reach_k`:
    - Setup: 1 counted seed person with role "Data Analyst" and course "Quantum Basket Weaving", plus 4 self-service people (via `make_member_client`) with the same role and course.
    - The roles list does not include Data Analyst unless it was already ≥5 counted or has a counted public holder.
    - `role_pathway` returns cohort_size None or 404 per RA6, and never shows the course row.
    - `path_twins` with that course returns no self-service person as a card and doesn't count them in the distribution.
  - `test_staff_verified_counts`: set `verified_at` on 4 self-service people → the cohort becomes 5 and is shown.
  - `test_vouch_by_seed_counts` and `test_vouch_by_uncounted_does_not_count`: A (self-service, unvouched) vouches B → B uncounted. A seed person vouches B → B counted.
  - `test_withdrawn_vouch_uncounts`.
  - `test_eval_ignores_uncounted`: `evaluate_twins` `n` is unchanged after adding 3 self-service graduates.
  - `test_own_profile_still_editable_when_uncounted`: an uncounted member can GET, POST and export their own data.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement the predicate and apply it at each site. Keep one definition only.
- [ ] **Step 4:** Run `uv run python -m pytest -q` (update Phase 2a tests that build cohorts from self-service members so those members are vouched or verified in the fixture), then `uv run python -m app.twins.evaluate --semester 6`. The line must be unchanged; record it in the report.
- [ ] **Step 5:** Commit `feat(privacy): only counted people (seed, import, verified or vouched) enter any statistic`.

### Task 4: Vouch links API

**Files:** Create `backend/app/links.py`, `backend/app/trust/{__init__,schemas,service,routes}.py`. Modify `backend/app/main.py`. Test: `backend/tests/test_vouch.py`.

**Interfaces:**
- `links.issue(session, purpose, person_id, created_by_account_id, ttl: timedelta) -> str` (raw token), `links.peek(session, purpose, raw) -> SingleUseLink | None` (valid and unused only), `links.consume(session, purpose, raw, account_id) -> SingleUseLink | None`. Consume is an atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now RETURNING`. Reuse `auth.tokens.utcnow` for time.
- Endpoints (all JSON):
  - `GET /api/me/trust` → `{counted: bool, via: "seed"|"import"|"staff"|"vouch"|null, vouches_received: int, vouches_given: int, open_links: int}`.
  - `POST /api/me/vouch-links` → 201 `{"url": f"{public_base_url}/vouch#token=…", "expires_at"}`. 409 `{"detail": "create your profile first"}`. 429 `{"detail": "too many open vouch links"}` when 3 are open.
  - `POST /api/vouch/preview {token}` → `{display_name, batch_year, branch_code}` of the vouchee, or 400 `{"detail": "link invalid or expired"}`. Requires sign-in, so it isn't an anonymous oracle.
  - `POST /api/vouch/confirm {token}` → 201 `{"status": "vouched"}`. Validates every rule in Global Constraints, otherwise 422 with one of: `"you can't vouch for yourself"`, `"only pre-loaded or staff-verified profiles can vouch"`, `"you can only vouch for batchmates in your branch (±1 year)"`, `"you've reached the limit of 10 vouches"`. The link is consumed only on success.
  - `GET /api/me/vouches-given` → list `{vouch_id, display_name, batch_year, created_at}`.
  - `DELETE /api/me/vouches-given/{vouch_id}` → 204 (sets `withdrawn_at`). Someone else's vouch → 404.

- [ ] **Step 1: Write the failing tests**: one per endpoint and rule above, plus:
  - `test_vouch_link_single_use`
  - `test_vouch_link_expires_after_7_days` (patch `utcnow`)
  - `test_preview_requires_sign_in` → 401
  - `test_failed_confirm_does_not_consume`: a rule-violating confirm leaves the link usable by an eligible voucher.
  - `test_vouch_makes_counted`: after confirm, `GET /api/me/trust` for the vouchee shows `counted: true, via: "vouch"`.
- [ ] **Step 2:** Run `uv run python -m pytest tests/test_vouch.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement it. Seed people have no accounts, so add a test helper `attach_account(session, person, email)` (tests only) to sign in as a seed person.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(trust): batchmate vouch links`.

### Task 5: Staff people API

**Files:** Modify `backend/app/auth/deps.py` (`current_staff`), `backend/app/trust/{schemas,service,routes}.py`. Test: `backend/tests/test_staff.py`.

**Interfaces:**
- `deps.current_staff(account = Depends(current_account)) -> Account`, which raises 403 `{"detail": "staff only"}`.
- `GET /api/staff/people?state=pending|verified|all&branch_code=CSE` → list `{person_id, display_name, batch_year, branch_code, origin, email (account email or null), counted, via, created_at}`. `pending` = self_service and not counted. Ordered created_at desc, at most 200.
- `POST /api/staff/people/{person_id}/verify` → 200 (sets `verified_at` and `verified_by_account_id`). `POST /api/staff/people/{person_id}/unverify` → 200 (clears both). A non-self-service person → 422 `{"detail": "only self-service profiles need verification"}`.

- [ ] **Step 1: Write the failing tests**:
  - A member gets 403 on all three endpoints.
  - Staff (email in `settings.admin_emails`, patched via monkeypatch) sees a new self-service member as pending.
  - After verify they show as counted with `via == "staff"`. Unverify reverses it.
  - Verifying a seed person → 422.
  - Origin guard: a staff POST without Origin → 403 `"bad origin"`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(trust): staff verification of self-service profiles`.

### Task 6: Claim links for pre-loaded records

**Files:** Create `backend/app/claims/{__init__,schemas,service,routes}.py`. Modify `backend/app/main.py`. Test: `backend/tests/test_claims.py`.

**Interfaces:**
- `POST /api/staff/people/{person_id}/claim-link` (staff) → 201 `{"url": f"{public_base_url}/claim#token=…", "expires_at"}`. 422 `{"detail": "only unclaimed pre-loaded records can be claimed"}` if the person is self_service or already owned by an account.
- `POST /api/claim/preview {token}` (signed in) → `{display_name, batch_year, branch_code, events: int}`, or 400 `{"detail": "link invalid or expired"}`.
- `POST /api/claim/confirm {token, consent_profile_storage: true, confirm_adult: true, visibility, consent_public_listing?}` → 201 `PersonOut`. It sets `account.person_id`, `person.claimed = True` and the chosen visibility, records the consents (same helper as profile creation), sets `account.adult_attested_at`, and consumes the link. Errors:
  - 409 `{"detail": "your account already has a profile"}`.
  - 422 for consent or visibility rule violations; the link is not consumed.
  - 400 for a bad token.

- [ ] **Step 1: Write the failing tests**:
  - Happy path: the seed person is now in `/api/me`, and their events are listed in `/api/me/events`.
  - `test_claim_single_use`.
  - `test_claim_rejects_account_with_profile`.
  - `test_cannot_issue_for_self_service_or_owned`.
  - `test_failed_claim_does_not_consume`.
  - `test_claimed_person_stays_counted` (origin still seed).
  - `test_member_cannot_issue_claim_link` → 403.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it, reusing `links.py` and the profile consent helper. Factor that helper out of `profile/service.py` if it is private.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(claims): staff-issued claim links for pre-loaded records`.

### Task 7: Role explainers

**Files:** Create `backend/app/explainers/{__init__,schemas,service,routes}.py`. Modify `backend/app/pathway/schemas.py` and `service.py` (add `explainers: list[ExplainerOut]` to `PathwayResult`, published only, newest first, max 3) and `main.py`. Test: `backend/tests/test_explainers.py`.

**Interfaces:**
- `ExplainerOut(id, role_key, author_label, author_batch_year, body, published_at)`. `author_label` follows the Global Constraints rule.
- `GET /api/me/explainers` → own explainers with status.
- `GET /api/me/explainer-roles` → roles the member may write for: counted, and holds a job with that role.
- `POST /api/me/explainers {role_key, body}` → 201 pending. 422 `{"detail": "you can only write about a role you've held"}` / `"your profile must count before you can write an explainer"` / body length errors. 409 `{"detail": "you already have an explainer for this role"}`.
- `DELETE /api/me/explainers/{id}` → 204 (own only, any status).
- `GET /api/staff/explainers?status=pending` (staff) → includes `author_display_name` and `email` for moderation. `POST /api/staff/explainers/{id}/publish` and `/reject` → 200.
- Explainers appear in `PathwayResult.explainers` even when the pathway is otherwise suppressed, because they're opted-in published text. They are **never** shown for a role that is RA6-hidden (404).

- [ ] **Step 1: Write the failing tests**:
  - `test_pending_not_public`: a pending explainer is absent from the pathway and from any non-owner non-staff response.
  - `test_publish_shows_with_public_name` and `test_aggregate_author_anonymous`: label `"A 2022 graduate"`, and the display name is absent from `model_dump_json()`.
  - `test_must_hold_role` and `test_must_be_counted`.
  - `test_one_live_per_role`.
  - `test_reject_then_rewrite_ok`.
  - `test_author_erasure_removes_explainers` (DELETE /api/me cascades).
  - `test_staff_only_moderation`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(explainers): senior-written role explainers with staff moderation`.

### Task 8: SMTP email sender (off by default)

**Files:** Modify `backend/app/config.py`, `backend/app/auth/email.py`, `backend/app/main.py` (startup check). Test: `backend/tests/test_smtp.py`.

**Interfaces:**
- `SmtpEmailSender(host, port, username, password, from_addr, starttls)`, which implements `EmailSender.send`.
  - It opens `smtplib.SMTP(host, port, timeout=10)`, calls `starttls()` when configured and `login()` when a username is set, then sends an `email.message.EmailMessage` with `From`, `To`, `Subject` and a plain-text body.
  - It never logs the body.
- `get_email_sender()` returns it when `email_backend == "smtp"`.
- `create_app()` raises `RuntimeError("SMTP email backend needs SMTP_HOST and SMTP_FROM")` when they're missing.

- [ ] **Step 1: Write the failing tests** (monkeypatch `smtplib.SMTP` with a recording fake):
  - The message has the right headers and body.
  - `starttls` and `login` are called when configured.
  - No body appears in captured logs (`caplog`).
  - The startup check raises.
  - `email_backend` accepts `"smtp"`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `uv run python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(email): SMTP sender behind EMAIL_BACKEND=smtp`.

### Task 9: Frontend: trust status, vouch and claim pages

**Files:** Create `frontend/app/vouch/page.tsx`, `frontend/app/claim/page.tsx`, `frontend/components/{TrustStatus,VouchConfirm,ClaimForm}.tsx`. Modify `frontend/app/me/page.tsx` and `frontend/lib/api.ts` (types plus functions `getTrust`, `createVouchLink`, `previewVouch`, `confirmVouch`, `listVouchesGiven`, `withdrawVouch`, `previewClaim`, `confirmClaim`). Tests: `frontend/tests/{TrustStatus,VouchConfirm,ClaimForm}.test.tsx`.

**Behaviour:**
- `/me` shows `TrustStatus` above the timeline:
  - **Counted:** "Your profile counts toward branch statistics (verified by {via})".
  - **Not counted:** "Your profile doesn't count toward statistics yet. Ask a batchmate from your branch (±1 year) to vouch for you." With a button "Create a vouch link", which shows the URL, a copy button and a WhatsApp share link `https://wa.me/?text=<encoded message+url>`.
  - A "Vouches you've given" list with withdraw buttons.
- `/vouch` and `/claim` read `#token=` from `location.hash` and then strip it with `history.replaceState`, capturing the token before stripping. A `useRef` guard keeps it safe under StrictMode.
  - Signed out → link to `/login` with a note to reopen the link after signing in. Store the token in `sessionStorage` under `pendingVouch` / `pendingClaim` and restore it after login on `/me`.
  - `/vouch` shows "Vouch for {name}, {branch} {batch}?" with a button "Yes, I know them", then shows success or the 422 message.
  - `/claim` shows the record summary plus the same consent and 18+ controls as ProfileForm (reuse its pieces), then redirects to `/me`.

- [ ] **Step 1: Write the failing tests** (mocked API): TrustStatus in both states, including that the WhatsApp href contains the encoded URL. VouchConfirm doesn't call confirm until the click, and shows 422 text. ClaimForm gates submit on the storage consent and the 18+ box, plus listing consent when public. Token strip runs once under a double-invoked effect.
- [ ] **Step 2:** Run `cd frontend && npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: green, with First Load JS ≤150 kB for /me, /vouch and /claim.
- [ ] **Step 5:** Commit `feat(web): trust status, vouch and claim pages`.

### Task 10: Frontend: staff console and role explainers

**Files:** Create `frontend/app/staff/page.tsx` (server: `getMe()`; a non-staff user → `notFound()`), `frontend/components/{StaffPeople,StaffExplainers,StaffClaimLinks,ExplainerList,ExplainerForm}.tsx`. Modify `frontend/app/roles/[roleKey]/page.tsx` (ExplainerList under the headline), `frontend/app/me/page.tsx` (ExplainerForm when explainer-roles is non-empty), `frontend/components/SiteHeader.tsx` (a "Staff" link for staff), and `lib/api.ts`. Tests: `frontend/tests/{StaffPeople,StaffExplainers,ExplainerList,ExplainerForm}.test.tsx`.

**Behaviour:**
- `/staff` has three sections:
  - Pending profiles (verify/unverify buttons).
  - Explainers awaiting review (publish/reject, with the full body).
  - "Claim links": a person_id input plus a "Create claim link" button that shows the URL once with copy.
- The role page shows up to 3 explainers titled "A day as a {role_name}", with "— {author_label}".
- ExplainerForm on /me: a role select from explainer-roles and a textarea with a live character count (80–1500). After submit it shows "Sent for review". Own explainers are listed with status and delete.

- [ ] **Step 1: Write the failing tests** (mocked API): each component renders, buttons call the right API, and the char count disables submit outside 80–1500. ExplainerList shows the author label exactly as given.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: green, with First Load JS ≤150 kB for /staff and /roles/[roleKey].
- [ ] **Step 5:** Commit `feat(web): staff console and role explainers`.

### Task 11: PWA shell, end-to-end flows, docs

**Files:** Create `frontend/app/manifest.ts`, `frontend/public/sw.js`, `frontend/public/icons/icon-{192,512}.png` (simple generated monogram "JL" on the brand colour, made with a small Node script committed under `frontend/scripts/make-icons.mjs` using `sharp` only if installable, otherwise hand-made PNGs), `frontend/app/offline/page.tsx`, `frontend/components/RegisterSW.tsx` (registers `/sw.js` in production builds only, `process.env.NODE_ENV === "production"`), `frontend/e2e/trust.spec.ts`, `frontend/e2e/pwa.spec.ts`. Modify `frontend/app/layout.tsx`, `docs/privacy.md`, `README.md`.

**Behaviour:**
- Manifest: name "JNNCE Legacy", short_name "Legacy", start_url "/", display "standalone", theme/background colours from the CSS tokens, and the two icons.
- `sw.js`:
  - Install pre-caches `["/", "/offline", "/icons/icon-192.png", "/icons/icon-512.png"]`.
  - Fetch: for navigations, try the network, falling back to the cached `/offline`. For `/_next/static/*` and `/icons/*`, cache-first. Everything else, and **always** `/api/*`, `/me`, `/staff`, `/vouch` and `/claim`, goes network-only.
  - Activate deletes old caches (versioned name `legacy-shell-v1`).
- `trust.spec.ts` (desktop + mobile):
  - Member A signs up (self-service) and creates a vouch link.
  - Member B is a seed person signed in via a claim link issued by a staff account. The staff email comes through `ADMIN_EMAILS` in the Playwright API env, and staff signs in through the outbox.
  - B opens A's vouch link and confirms. A's /me shows "Your profile counts…".
  - Staff publishes B's explainer, and it appears on B's role page.
  - `scrollWidth <= 375` on /vouch, /claim and /staff (mobile).
- `pwa.spec.ts` (desktop, against `npm run build && npm run start` on port 3100 via a separate Playwright project or config): `/manifest.webmanifest` returns JSON with name "JNNCE Legacy"; the service worker registers; with the context offline, navigating to `/roles` shows the offline page text "You're offline".
- `docs/privacy.md`:
  - Counted-person rule and why: fake accounts.
  - Vouching and claims.
  - Staff can see self-service emails, and why.
  - Explainers: moderation and anonymous authors.
  - SMTP settings.
  - Kannada support.
  - SW never caches personal data.
  - Remove the now-closed "fake accounts" deployment blocker, replacing it with "staff must review pending profiles".
- `README.md`: how to make yourself staff in dev (`ADMIN_EMAILS=you@example.com`), and the `/staff` page.

- [ ] **Step 1:** Write `trust.spec.ts` and `pwa.spec.ts`. Run them. Expected: FAIL (no manifest or SW). The trust flow may already pass from Tasks 9–10; say so honestly.
- [ ] **Step 2:** Implement the PWA files and docs.
- [ ] **Step 3:** Run `cd backend && uv run python -m pytest -q`, then `cd frontend && npm test && npm run build && npm run e2e` (all specs, both projects). Expected: all green.
- [ ] **Step 4:** Commit `feat(web): installable PWA shell with offline page; e2e trust flow; privacy docs` (it may be split into 2–3 commits).

---

## Phase 2b exit criteria
- All suites green. The Phase 1 and 2a e2e still pass. `docs/twins-eval.md` is unchanged, or re-recorded with an explanation.
- `docs/privacy.md` "Before any deployment" still lists: an email provider choice (SMTP credentials), a production SECRET_KEY / COOKIE_SECURE / ALLOWED_ORIGINS, rate limiting, token and link purge, session revocation, and staff review of pending profiles.
- Still deferred to later phases: Google sign-in (if a college domain is ever confirmed), resume → timeline with Claude, River of Paths, Constellation, Ask the Legacy.
