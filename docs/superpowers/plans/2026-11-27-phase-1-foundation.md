# Phase 1: Foundation, Role Pathway & Path Twins v0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running local stack where a student can pick a role and see the honest, k-anonymised pathway of CSE seniors who reached it, and can enter their current semester state to find their 5 "Path Twins". All of it runs on a deterministic demo dataset.

**Architecture:** A FastAPI service over PostgreSQL 16 + pgvector (one datastore). Every course, project, internship, job, honor and outcome is a row in a single `event` table, linked to canonical `entity` rows. Pathway and Twins are pure query/service functions with thin HTTP routes. A Next.js App Router frontend reads the API through one typed client.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, pytest, psycopg 3 · PostgreSQL 16 (`pgvector/pgvector:pg16` image) · Next.js 15, TypeScript, Tailwind, shadcn/ui, Vitest + Testing Library, Playwright · Docker Compose.

**Spec:** `README.md` (product scope) + `docs/research-and-vision.md` (§3 features ★1 Path Twins and ★2 honest stats, §5 architecture). Read both before starting.

## Global Constraints

- `K_MIN = 5`: no aggregate statistic (counts, shares, distributions) is returned when the cohort has fewer than 5 distinct people; the response carries `suppressed: true` instead.
- Counts are **distinct people**, never events (a person with 3 jobs as "software-engineer" counts once).
- `person.visibility` ∈ {`public_campus`, `aggregate_only`}. `aggregate_only` people count in stats but are **never named** in any response.
- `event.verification` ∈ {`self_reported`, `peer_vouched`, `staff_verified`, `document_verified`}. "Verified" in filters means anything except `self_reported`.
- `event.kind` ∈ {`course`, `project`, `internship`, `job`, `honor`, `certification`, `higher_study`, `other_outcome`}. Outcome kinds = {`job`, `higher_study`, `other_outcome`}.
- `event.semester` is NULL or an integer 1–8 (DB check constraint).
- Entity keys come only from `normalize_key()`; `(kind, key)` is unique.
- `event.channel` (job events only, otherwise NULL) ∈ {`on_campus`, `off_campus`, `ppo`, `referral`}. `entity.segment` (company entities only, otherwise NULL) ∈ {`service`, `product`, `gcc`, `startup`, `core`, `govt_psu`, `academia`}.
- Path Twins similarity is **IDF-weighted Jaccard** with `w(e) = ln(1 + N / df(e))`, where N is the number of candidates and df(e) is the number of candidates whose snapshot contains e.
- Mobile-first: every Phase 1 page renders at 375px width without horizontal scroll (`document.documentElement.scrollWidth <= 375`).
- No scraping of any third-party site; demo data is synthetic (fake names from a fixed list, seeded RNG).
- Python 3.12, Node 22 LTS. API base URL from env `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`).
- The repo is not yet a git repository: Task 1 runs `git init`.

## Review Focus

1. **Entity name variants** ("Machine Learning", "machine-learning ", alias "ML") must collapse to one entity, or the stats split. Pinned in Task 3.
2. **A person with several events of the same entity** (two internships at TCS, two SE jobs) must count once. Pinned in Task 5.
3. **Cohort of exactly 4 vs 5** at the suppression boundary. Pinned in Task 5 and Task 7.
4. **`aggregate_only` people leaking names** through the seniors list or twin entries. Pinned in Task 5 and Task 7.
5. **A student with no matching items, or unknown keys** must get an empty twins list plus the unknown keys echoed back, with no 500 error. Semester 0 or 9 must return 422. Pinned in Task 9.
6. **An item every candidate has** (df = N) must still get a small positive weight. It must not divide by zero, and it must not dominate rarer items. Pinned in Task 7.
7. **The evaluation harness must not let a person match themselves** in leave-one-out, or it inflates the hit rate to 100%. Pinned in Task 8.

---

## File Structure

```
docker-compose.yml                 # postgres (pgvector) for dev + test DBs
backend/
  pyproject.toml                   # deps, pytest config
  alembic.ini, alembic/            # migrations
  app/
    main.py                        # FastAPI app factory, router mounting, CORS
    config.py                      # Settings (DATABASE_URL, K_MIN)
    db.py                          # engine, SessionLocal, get_session dependency
    models.py                      # ORM: Branch, Person, Entity, EntityAlias, Event, EventSkill, Consent
    entities.py                    # normalize_key, resolve_entity
    seed.py                        # seed_demo() + `python -m app.seed`
    pathway/service.py, pathway/routes.py, pathway/schemas.py
    twins/service.py,   twins/routes.py,   twins/schemas.py
    twins/evaluate.py              # leave-one-out harness + `python -m app.twins.evaluate`
  tests/
    conftest.py                    # test DB, session fixture, factories
    test_health.py, test_models.py, test_entities.py, test_seed.py,
    test_pathway_service.py, test_pathway_api.py, test_twins_service.py,
    test_twins_evaluate.py, test_twins_api.py
frontend/
  lib/api.ts                       # typed client + response types
  components/ShareBar.tsx, components/SuppressedNotice.tsx, components/PatternList.tsx
  app/roles/page.tsx, app/roles/[roleKey]/page.tsx, app/twins/page.tsx
  tests/*.test.tsx, e2e/smoke.spec.ts
```

---

### Task 1: Repo scaffold, database and health check

**Files:**
- Create: `.gitignore`, `docker-compose.yml`, `backend/pyproject.toml`, `backend/app/{__init__,main,config,db}.py`, `backend/tests/{conftest,test_health}.py`

**Interfaces:**
- Produces: `create_app() -> FastAPI`; `get_session() -> Iterator[Session]` (FastAPI dependency); `Settings.database_url: str`, `Settings.k_min: int = 5`; pytest fixtures `session` (a Session on `legacy_test`, every table truncated after each test) and `client` (a TestClient with `get_session` overridden to the same session).

- [ ] **Step 1:** `git init`. Add a `.gitignore` covering Python, Node, `.env` and `.venv`.
- [ ] **Step 2:** `docker-compose.yml` has the `db` service on image `pgvector/pgvector:pg16`, port 5432, user/pass `legacy/legacy`, and an init script that creates the databases `legacy` and `legacy_test` and runs `CREATE EXTENSION vector` in both.
- [ ] **Step 3: Write the failing test** `tests/test_health.py::test_health_returns_ok`: `client.get("/api/health")` → status 200, JSON `{"status": "ok", "db": "ok"}`.
- [ ] **Step 4:** Run `cd backend && pytest tests/test_health.py -v`. Expected: FAIL (import error or 404).
- [ ] **Step 5:** Implement `create_app()` with a `GET /api/health` route that runs `SELECT 1` through the session. Add CORS for `http://localhost:3000`.
- [ ] **Step 6:** Run `docker compose up -d db && pytest tests/test_health.py -v`. Expected: PASS.
- [ ] **Step 7:** Commit `chore: scaffold backend, docker db, health check`.

### Task 2: Core data model and first migration

**Files:**
- Create: `backend/app/models.py`, `backend/alembic/versions/0001_core.py`, `backend/tests/test_models.py`

**Interfaces:**
- Produces (SQLAlchemy 2.0 typed models):
  - `Branch(id, code: str unique, name: str)`
  - `Person(id, branch_id, display_name: str, batch_year: int /*graduation year*/, visibility: Visibility, claimed: bool=False, created_at)`
  - `Entity(id, kind: EntityKind, key: str, name: str, segment: CompanySegment | None)`, unique `(kind, key)`, with check `segment IS NULL OR kind = 'company'`. `EntityKind` ∈ {`course`, `skill`, `company`, `role`, `project_domain`, `honor_type`, `certification`, `program`}
  - `EntityAlias(id, kind: EntityKind, alias_key: str, entity_id)`, unique `(kind, alias_key)`
  - `Event(id, person_id, kind: EventKind, entity_id: int|None /*NULL only for other_outcome; primary: course/role/project_domain/honor_type/certification/program*/, org_entity_id: int|None /*company*/, title: str|None, semester: int|None, start_date: date|None, end_date: date|None, verification: Verification='self_reported', channel: Channel | None, source_url: str|None, detail: JSONB='{}')`, with checks `semester IS NULL OR semester BETWEEN 1 AND 8` and `channel IS NULL OR kind = 'job'`
  - `EventSkill(event_id, entity_id)`, composite PK
  - `Consent(id, person_id, purpose: str, granted_at, withdrawn_at: datetime|None)`
  - Python `enum.StrEnum`s `Visibility`, `EntityKind`, `EventKind`, `Verification`, `Channel`, `CompanySegment`, with exactly the values in Global Constraints.
  - `OUTCOME_KINDS: frozenset[EventKind] = {job, higher_study, other_outcome}`

- [ ] **Step 1: Write the failing tests** in `tests/test_models.py`:
  - `test_event_semester_out_of_range_rejected`: inserting an Event with `semester=9` raises `IntegrityError` on flush.
  - `test_entity_kind_key_unique`: two `Entity(kind="course", key="dbms")` raise `IntegrityError`.
  - `test_person_defaults`: a new Person has `claimed is False`. A new Event has `verification == "self_reported"` and `detail == {}`.
  - `test_channel_only_on_jobs`: an `internship` Event with `channel="ppo"` raises `IntegrityError`. A `job` Event with `channel="ppo"` saves.
  - `test_segment_only_on_companies`: `Entity(kind="course", key="x", name="X", segment="gcc")` raises `IntegrityError`.
- [ ] **Step 2:** Run `pytest tests/test_models.py -v`. Expected: FAIL (no module `app.models`).
- [ ] **Step 3:** Implement the models. Generate `0001_core` with `alembic revision --autogenerate` and hand-check that it includes the check constraint and both unique constraints. The conftest builds the schema with `alembic upgrade head` against `legacy_test`.
- [ ] **Step 4:** Run `pytest -v`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: core legacy data model (event timeline)`.

### Task 3: Entity normalisation and resolution

**Files:**
- Create: `backend/app/entities.py`, `backend/tests/test_entities.py`

**Interfaces:**
- Produces:
  - `normalize_key(raw: str) -> str`: lowercase, trim, replace every run of non-alphanumeric characters with a single `-`, and strip leading/trailing `-`. `"C++"` is special-cased to `"cpp"`, and `"C#"` to `"csharp"`.
  - `resolve_entity(session: Session, kind: EntityKind, raw_name: str) -> Entity`. It checks `EntityAlias` for `(kind, normalize_key(raw))` first, then `Entity`. If neither exists, it creates the Entity with `name=raw_name.strip()`.
  - `add_alias(session, kind: EntityKind, alias: str, entity: Entity) -> None`

- [ ] **Step 1: Write the failing tests**:
  - `test_normalize_variants`: `normalize_key("Machine Learning ") == normalize_key("machine-learning") == normalize_key("MACHINE  learning") == "machine-learning"`. Also `normalize_key("C++") == "cpp"` and `normalize_key("Node.js") == "node-js"`.
  - `test_resolve_is_idempotent`: resolving `"Machine Learning"` and then `"machine learning"` (kind skill) returns the same `id`, and the table holds 1 row.
  - `test_alias_resolves_to_canonical`: after `add_alias(s, "skill", "ML", ml)`, `resolve_entity(s, "skill", "ml").id == ml.id`.
  - `test_same_key_different_kind_distinct`: `"Data Science"` as `role` and as `skill` gives two different ids.
- [ ] **Step 2:** Run `pytest tests/test_entities.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the three functions in `app/entities.py`.
- [ ] **Step 4:** Run `pytest tests/test_entities.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: entity normalisation with aliases`.

### Task 4: Deterministic demo dataset

**Files:**
- Create: `backend/app/seed.py`, `backend/tests/test_seed.py`

**Interfaces:**
- Consumes: `resolve_entity`, models.
- Produces: `seed_demo(session, branch_code: str = "CSE", n_people: int = 120, seed: int = 42) -> Branch`. The CLI `python -m app.seed` runs it against `DATABASE_URL`, deleting existing data for that branch first.
- Content rules (these make the demo honest, not rosy):
  - Batches 2019–2026, spread roughly evenly. About 70% `public_campus`, 30% `aggregate_only`.
  - Each person has 4–8 `course` events (semesters 3–8) drawn from a fixed list of ≥ 20 real-sounding CSE electives, 1–3 `project` events (semesters 4–8, each with a `project_domain` entity and 2–4 `EventSkill`s) and 0–2 `internship` events (semesters 6–8, `org_entity_id` set to a company).
  - Graduated batches (≤ 2025) each have ≥ 1 outcome event. Of those, ~70% are `job` with roles named exactly "Software Engineer", "Data Analyst", "ML Engineer", "Cybersecurity Analyst", "Product Analyst" and "Embedded Engineer" (keys `software-engineer`, `data-analyst`, `ml-engineer`, …), ~15% `higher_study`, and ~15% `other_outcome` (titles "Startup founder", "Preparing for GATE", "Still searching"). Batch 2026 has no outcomes.
  - Roles correlate with electives (ml-engineer people mostly took the ML and DL electives). This lets Pathway and Twins show real signal.
  - At least 15 companies, each with a `segment`, covering every segment value except `academia` (for example TCS/Infosys/Accenture = service, Tata Elxsi = core, a Bengaluru GCC = gcc). Job channels are ~55% `on_campus`, 20% `off_campus`, 15% `ppo` and 10% `referral`. A `ppo` job's company always equals the company of one of that person's internships.
  - The verification mix: 50% self_reported, 25% peer_vouched, 15% staff_verified and 10% document_verified.

- [ ] **Step 1: Write the failing tests**:
  - `test_seed_is_deterministic`: two runs with `seed=42` into fresh sessions give identical lists of `(display_name, batch_year, sorted event entity keys)`.
  - `test_seed_has_honest_outcomes`: among graduated people, the share with `higher_study` or `other_outcome` is ≥ 0.20, and every graduated person has ≥ 1 outcome event.
  - `test_seed_every_role_has_cohort_at_least_k`: each of the 6 roles has ≥ 5 distinct people.
  - `test_seed_semesters_valid`: every non-null `semester` is within 1–8.
  - `test_seed_ppo_matches_internship`: for every `ppo` job, `org_entity_id` is in that person's set of internship `org_entity_id`s, and there are ≥ 5 such jobs.
- [ ] **Step 2:** Run `pytest tests/test_seed.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `seed_demo` with `random.Random(seed)`. Never use the global `random`.
- [ ] **Step 4:** Run `pytest tests/test_seed.py -v`. Expected: PASS. Then run `python -m app.seed` against the dev DB and check that it prints `Seeded 120 people for CSE`.
- [ ] **Step 5:** Commit `feat: deterministic honest demo dataset`.

### Task 5: Role Pathway service

**Files:**
- Create: `backend/app/pathway/{__init__,schemas,service}.py`, `backend/tests/test_pathway_service.py`

**Interfaces:**
- Produces (Pydantic models in `schemas.py`):
  - `PatternRow(key: str, name: str, people: int, share: float /*people/cohort_size, 2dp*/)`
  - `SeniorCard(person_id: int, display_name: str, batch_year: int, current_title: str | None, company: str | None)`
  - `PathwayResult(branch_code: str, role_key: str, role_name: str, cohort_size: int, suppressed: bool, verified_only: bool, courses: list[PatternRow], internships: list[PatternRow], skills: list[PatternRow], project_domains: list[PatternRow], entry_channels: list[PatternRow], company_segments: list[PatternRow], ppo_companies: list[PatternRow], seniors: list[SeniorCard])`. Doorways v0 is `entry_channels` (key = channel value, name = "On campus" / "Off campus" / "PPO from internship" / "Referral"), `company_segments` (key = segment value) and `ppo_companies` (companies of the cohort's `ppo` jobs for this role).
  - `RoleSummary(key: str, name: str, people: int | None /*None when < K_MIN*/)`
- Functions in `service.py`:
  - `role_pathway(session, branch_code: str, role_key: str, verified_only: bool = False, top_n: int = 10) -> PathwayResult`. It raises `LookupError` for an unknown branch or role.
  - `list_roles(session, branch_code: str) -> list[RoleSummary]`, sorted by people (desc, None last), then by name.
- Semantics: the cohort is the distinct people in the branch with ≥ 1 `job` event whose `entity_id` is the role. With `verified_only`, only job events whose verification ≠ `self_reported` define the cohort. If `cohort_size < K_MIN`, all pattern lists and `seniors` are empty and `suppressed=True`. Pattern rows are computed over the cohort's events of the matching kind: courses come from `course` entity_id, internships from `internship` org_entity_id, skills from EventSkill on any event, and project_domains from `project` entity_id. Rows are sorted by people (desc), then name (asc), truncated to `top_n`. Seniors are cohort members with `public_campus` visibility, at most 20, sorted by batch_year (desc). `current_title`/`company` come from their latest job event for that role.

- [ ] **Step 1: Write the failing tests**, using small hand-built fixtures and not the seed:
  - `test_pathway_counts_distinct_people`: 5 SE people, one of whom has 2 TCS internships. The `internships` row for TCS shows `people == count of distinct people`, not events.
  - `test_pathway_suppressed_at_four`: a cohort of 4 gives `suppressed is True`, `courses == []` and `seniors == []`, with `cohort_size == 4`.
  - `test_pathway_not_suppressed_at_five`: adding a 5th person gives `suppressed is False`.
  - `test_pathway_hides_aggregate_only_names`: of 6 cohort members, 2 are `aggregate_only`. `len(seniors) == 4`, and no aggregate-only `display_name` appears anywhere in `result.model_dump_json()`, while `cohort_size == 6`.
  - `test_pathway_verified_only_filters_cohort`: 6 people, 2 of whom have only self_reported jobs. With `verified_only=True`, `cohort_size == 4` and `suppressed is True`.
  - `test_pathway_share_rounding`: 3 of 7 people → `share == 0.43`.
  - `test_unknown_role_raises`: `pytest.raises(LookupError)`.
  - `test_doorways_counted_per_person`: of 5 SE people, 2 have `ppo` SE jobs at TCS (one of them twice) → the `entry_channels` row `ppo` has `people == 2`, `ppo_companies == [PatternRow(key="tcs", name="TCS", people=2, share=0.4)]`, and the `company_segments` row `service` counts distinct people.
  - `test_list_roles_hides_small_counts`: a role with 3 people shows `people is None`.
- [ ] **Step 2:** Run `pytest tests/test_pathway_service.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement with SQLAlchemy `select(... func.count(distinct(Event.person_id)))`, grouped by entity. Use one query per pattern list, filtered to cohort ids through a CTE.
- [ ] **Step 4:** Run `pytest tests/test_pathway_service.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: k-anonymised role pathway service`.

### Task 6: Pathway HTTP API

**Files:**
- Create: `backend/app/pathway/routes.py`, `backend/tests/test_pathway_api.py`
- Modify: `backend/app/main.py` (include the router)

**Interfaces:**
- Produces:
  - `GET /api/branches/{branch_code}/roles` → `list[RoleSummary]`
  - `GET /api/branches/{branch_code}/roles/{role_key}/pathway?verified_only=false&top_n=10` → `PathwayResult`. `top_n` must be within 1–25, or the API returns 422. A `LookupError` maps to 404 `{"detail": "unknown branch or role"}`.

- [ ] **Step 1: Write the failing tests** (seed via `seed_demo(session, n_people=120)`):
  - `test_roles_endpoint_lists_six_roles`: 200 with 6 items, each `people >= 5`.
  - `test_pathway_endpoint_ok`: `/api/branches/CSE/roles/ml-engineer/pathway` returns 200, `cohort_size >= 5` and a non-empty `courses`.
  - `test_pathway_unknown_role_404` and `test_pathway_top_n_out_of_range_422` (`top_n=0`).
- [ ] **Step 2:** Run `pytest tests/test_pathway_api.py -v`. Expected: FAIL (404 for all).
- [ ] **Step 3:** Implement the routes as thin wrappers over the service.
- [ ] **Step 4:** Run `pytest -v`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: pathway API`.

### Task 7: Path Twins service (IDF-weighted, explainable similarity)

**Files:**
- Create: `backend/app/twins/{__init__,schemas,service}.py`, `backend/tests/test_twins_service.py`

**Interfaces:**
- Consumes: `normalize_key`, models, `OUTCOME_KINDS`, `Settings.k_min`.
- Produces:
  - `TwinQuery(branch_code: str, semester: int /*1–8*/, items: list[str] /*raw names; any entity kind*/, k: int = 5 /*5–20*/)`
  - `Twin(label: str, person_id: int | None, batch_year: int, similarity: float /*3dp*/, shared: list[str] /*entity names*/, next_steps: list[str] /*titles/names of their events with semester > query semester, at most 5, ordered by semester*/, outcomes: list[str] /*role names, "Higher studies: <program>", or other_outcome title*/)`
  - `TwinsResult(semester: int, matched_items: list[str], unknown_items: list[str], twins: list[Twin], outcome_distribution: dict[str, int] | None, suppressed: bool)`
  - `path_twins(session, q: TwinQuery, exclude_person_id: int | None = None) -> TwinsResult`. `exclude_person_id` is for the evaluation harness only and is never exposed over HTTP.
  - `latest_outcome_label(session, person_id: int) -> str | None`, the label rule used both in `outcome_distribution` and by Task 8.
- Algorithm (the decision the tests can't fully fix):
  - Resolve each raw item by `normalize_key` against `Entity.key` (any kind) and aliases. Items that don't resolve go to `unknown_items`. The student set is S.
  - Candidates are branch people with ≥ 1 outcome event. A candidate's snapshot is the set of `entity_id`s of their events with `semester IS NOT NULL AND semester <= q.semester`, plus the `EventSkill` entities of those events.
  - Weights: N = the number of candidates (after `exclude_person_id` is removed), and df(e) = the number of candidates whose snapshot contains e. `w(e) = ln(1 + N / df(e))`. Student items no candidate has get `df = 1` (maximum weight). They only affect the denominator, and a union item missing from the student set uses its own df.
  - `similarity = Σ_{e ∈ S ∩ snap} w(e) / Σ_{e ∈ S ∪ snap} w(e)` (IDF-weighted Jaccard). Keep candidates with similarity > 0. Sort by similarity (desc), then person_id (asc), and take `k`.
  - `label` is `display_name` and `person_id` is set for `public_campus`. For `aggregate_only`, `label = f"A {batch_year} graduate"` and `person_id = None`.
  - If `len(twins) < K_MIN`, then `outcome_distribution = None` and `suppressed = True`. Otherwise it counts, per twin, the label of their latest outcome.

- [ ] **Step 1: Write the failing tests** (hand-built fixtures):
  - `test_twins_rank_by_jaccard`: given student items {"DBMS", "Machine Learning", "Python"}, a candidate with exactly those three at semester ≤ 5 ranks first with `similarity == 1.0`.
  - `test_twins_rare_item_outranks_common`: 6 candidates all have "DBMS". Only candidate A also has "Cryptography". Student items {"DBMS", "Cryptography"}: A ranks first. Every other candidate whose snapshot is exactly {"DBMS"} has `0 < similarity < A.similarity`.
  - `test_twins_universal_item_positive_weight`: every candidate has "DBMS" and the student sends only "DBMS" → all twins have `similarity == 1.0` for candidates whose snapshot is exactly {"DBMS"}, and nothing raises (pins `w = ln 2 > 0`).
  - `test_twins_exclude_person`: `path_twins(s, q, exclude_person_id=A.id)` never returns A.
  - `test_twins_ignore_future_semesters`: a candidate whose matching items are all at semester 7 doesn't appear for `semester=5`.
  - `test_twins_next_steps_after_semester`: next_steps include only events with semester > 5, in semester order.
  - `test_twins_aggregate_only_anonymous`: such a twin has `person_id is None`, its label starts with `"A "`, and its display_name is absent from `model_dump_json()`.
  - `test_twins_distribution_suppressed_below_k`: only 4 candidates overlap → `suppressed is True` and `outcome_distribution is None`.
  - `test_twins_unknown_items_reported`: `items=["Quantum Basket Weaving", "DBMS"]` → `unknown_items == ["Quantum Basket Weaving"]` and `matched_items == ["DBMS"]`.
  - `test_twins_no_overlap_empty`: unknown items only → `twins == []`, `suppressed is True`, no exception.
  - `test_twins_exclude_ungraduated`: a 2026-batch person with no outcome event never appears.
- [ ] **Step 2:** Run `pytest tests/test_twins_service.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement it. Load candidate snapshots in one query (`person_id, entity_id`), compute df and the weights in Python, then fetch next_steps and outcomes for the top-k only.
- [ ] **Step 4:** Run `pytest tests/test_twins_service.py -v`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: path twins (idf-weighted semester-snapshot jaccard)`.

### Task 8: Twins leave-one-out evaluation harness

**Files:**
- Create: `backend/app/twins/evaluate.py`, `backend/tests/test_twins_evaluate.py`

**Interfaces:**
- Consumes: `path_twins(..., exclude_person_id=...)`, `latest_outcome_label`.
- Produces:
  - `TwinsEval(semester: int, n: int, hit_rate: float, baseline_rate: float)` (Pydantic, rates to 3dp)
  - `evaluate_twins(session, branch_code: str, semester: int, k: int = 5) -> TwinsEval`
  - CLI `python -m app.twins.evaluate --semester 6` prints `semester=6 n=… hit_rate=… baseline=…`.
- Procedure: for each graduated person P whose snapshot at `semester` is non-empty, (1) send their snapshot entity names as `items`, (2) call `path_twins` with `exclude_person_id=P.id`, (3) predict the mode of the twins' `latest_outcome_label` (ties go to the alphabetically first label). It's a hit if the prediction equals P's own label. Baseline: always predict the most common label among all *other* graduated people. People whose twins are empty count as misses. `n` = the number of people evaluated.

- [ ] **Step 1: Write the failing tests**:
  - `test_eval_never_self_matches`: on a dataset where every person has a unique snapshot and a unique label, `hit_rate == 0.0` (it would be 1.0 if a person could match themselves).
  - `test_eval_beats_baseline_on_seed`: on `seed_demo(n_people=120, seed=42)`, `evaluate_twins(s, "CSE", 6)` gives `n >= 60` and `hit_rate > baseline_rate`.
  - `test_eval_rates_bounded`: both rates are within [0, 1].
- [ ] **Step 2:** Run `pytest tests/test_twins_evaluate.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `evaluate_twins` and the CLI (`argparse`).
- [ ] **Step 4:** Run `pytest tests/test_twins_evaluate.py -v`. Expected: PASS. Run `python -m app.twins.evaluate --semester 6` on the dev DB and paste the output line into `docs/twins-eval.md`, along with the date.
- [ ] **Step 5:** Commit `feat: leave-one-out evaluation for path twins`.

### Task 9: Path Twins HTTP API

**Files:**
- Create: `backend/app/twins/routes.py`, `backend/tests/test_twins_api.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Produces: `POST /api/twins` with body `TwinQuery` → `TwinsResult`. Pydantic rejects `semester` outside 1–8, `k` outside 5–20, or more than 50 items with 422. An unknown `branch_code` returns 404.

- [ ] **Step 1: Write the failing tests** (seeded DB):
  - `test_twins_endpoint_returns_five`: `{"branch_code":"CSE","semester":5,"items":["Machine Learning","Python","DBMS"]}` returns 200 with `len(twins) == 5`, `suppressed is False` and a non-empty `outcome_distribution`.
  - `test_twins_semester_zero_422` and `test_twins_semester_nine_422`.
  - `test_twins_empty_items_ok`: `items=[]` returns 200 with `twins == []`.
- [ ] **Step 2:** Run `pytest tests/test_twins_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the route.
- [ ] **Step 4:** Run `pytest -v`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: twins API`.

### Task 10: Frontend scaffold and Role Pathway pages

**Files:**
- Create: `frontend/` via `npx create-next-app@15 frontend --ts --tailwind --app --eslint`, then `npx shadcn@latest init`
- Create: `frontend/lib/api.ts`, `frontend/components/{ShareBar,SuppressedNotice,PatternList}.tsx`, `frontend/app/roles/page.tsx`, `frontend/app/roles/[roleKey]/page.tsx`, `frontend/tests/{ShareBar,SuppressedNotice}.test.tsx`, `frontend/vitest.config.ts`

**Interfaces:**
- Consumes: the Task 6 endpoints.
- Produces:
  - `lib/api.ts` exports TS types `PatternRow`, `SeniorCard`, `PathwayResult`, `RoleSummary`, `TwinQuery`, `Twin`, `TwinsResult` (fields identical to the Pydantic models, in snake_case), plus `getRoles(branch: string): Promise<RoleSummary[]>`, `getPathway(branch: string, role: string, verifiedOnly?: boolean): Promise<PathwayResult>` and `postTwins(q: TwinQuery): Promise<TwinsResult>`. Every function throws `ApiError {status: number, detail: string}` on a non-2xx response.
  - `<ShareBar people={n} share={0.43} />` renders "n people · 43%" and a bar whose width equals the share.
  - `<SuppressedNotice cohortSize={n} kMin={5} />` renders "Only n people so far: we show patterns once at least 5 seniors share this path." When `n === 0`, it renders "No seniors on this path yet."
- Page behaviour: `/roles` lists roles (when `people` is null it shows "fewer than 5"). `/roles/[roleKey]` is a server component that shows the cohort size headline ("Based on N seniors"), a "Verified only" toggle (query param `verified=1`), a "How they got in" section (`entry_channels`, `company_segments`, and `ppo_companies` titled "Internships that became offers"), four `PatternList` sections and the seniors grid. The layout is a single column under 640px, or `SuppressedNotice` when `suppressed`. The branch is fixed to `CSE` in Phase 1.

- [ ] **Step 1: Write the failing tests**: `ShareBar.test.tsx` checks that the text "3 people · 43%" is present and that the bar's style width is `43%`. `SuppressedNotice.test.tsx` covers both copy variants exactly as written above.
- [ ] **Step 2:** Run `cd frontend && npx vitest run`. Expected: FAIL.
- [ ] **Step 3:** Implement the API client, the components and both pages.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS. Then run `npm run build`. Expected: success.
- [ ] **Step 5:** Commit `feat: role pathway pages`.

### Task 11: Path Twins page and end-to-end smoke

**Files:**
- Create: `frontend/app/twins/page.tsx`, `frontend/components/TwinCard.tsx`, `frontend/e2e/smoke.spec.ts`, `frontend/playwright.config.ts`, `.claude/launch.json` (configs `api`: `uvicorn app.main:app --port 8000` from `backend/`; `web`: `npm run dev` from `frontend/`, port 3000)

**Interfaces:**
- Consumes: `postTwins`, `SuppressedNotice`.
- Page behaviour: a semester select (1–8) and a tag input for items (free text, comma or Enter adds a tag), then a "Find my twins" button. Results show one `TwinCard` per twin (label, batch, similarity as %, shared items as chips, "What they did next" list, outcomes) and an outcome distribution bar list, or `SuppressedNotice` when suppressed. `unknown_items` appear as "Not in our records yet: …".

- [ ] **Step 1: Write the failing e2e test** `e2e/smoke.spec.ts` (runs against the seeded dev DB with both servers up):
  - `/roles` shows at least 6 role links. Clicking `ML Engineer` shows a heading containing "Based on" and the word "seniors".
  - On `/twins`, choosing semester 5, adding tags "Machine Learning", "Python" and "DBMS" and clicking "Find my twins" shows 5 elements with `data-testid="twin-card"`.
  - `mobile` project (viewport 375×812): on `/roles`, `/roles/ml-engineer` and `/twins` (after a search), `await page.evaluate(() => document.documentElement.scrollWidth) <= 375`.
- [ ] **Step 2:** Run `npx playwright test`. Expected: FAIL (no `/twins` route).
- [ ] **Step 3:** Implement `TwinCard` and the twins page.
- [ ] **Step 4:** Run `python -m app.seed`, start both servers, then `npx playwright test`. Expected: PASS. Also run backend `pytest -v`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: path twins page + e2e smoke`.

---

## Phase 1 exit criteria
- `pytest` and `vitest` are green, and the Playwright smoke test (desktop + mobile) passes on a fresh `docker compose up` + `python -m app.seed`.
- `docs/twins-eval.md` records a Sem 6 hit rate above the baseline.
- `next build` reports first-load JS ≤ 150 KB (compressed) for `/roles/[roleKey]` and `/twins`.
- Before Phase 2: ask the T&P cell whether JNNCE uses Superset (or similar) and what aggregate exports are possible, and note the answer in the retro.
- A 5-minute demo to 5 CSE juniors: can each find their twins and name one concrete next step? Record the feedback in `docs/retros/phase-1.md` before writing the Phase 2 plan.
