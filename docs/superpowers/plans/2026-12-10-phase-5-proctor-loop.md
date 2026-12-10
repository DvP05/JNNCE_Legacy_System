# Phase 5: Proctor Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend tasks follow `/.ux-profile.md` ("The Legacy Ledger").

**Goal:** Let students set a target role, see Gap Radar and keep a roadmap, then share it with their faculty proctor. Proctors get a mentee view. A department proctor sheet links the two, and a demo copy with sample data makes the whole loop easy to show faculty and staff.

**Architecture:**
- A new `app/path/` backend package (targets, Gap Radar on top of `role_pathway()`, roadmap, sharing) and an `app/proctor/` package (sheet import, mentee matching, proctor views), plus one migration (`0008_proctor_loop`).
- Frontend: a `/me` "My path" section, a `/proctor` route, a staff "Proctors" section and a "Set as my target" action on role pages.
- The seed gains `--demo`.

**Tech Stack:** Existing FastAPI, SQLAlchemy, Alembic and Postgres backend; Next.js 15 frontend. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-phase-5-proctor-loop-design.md`. Its sections 6, 7 and 7a are binding. Earlier specs and plans still bind, especially Phase 4's (`docs/superpowers/specs/2026-12-09-phase-4-pilot-launch-design.md`, plus rulings R1–R10 recorded in its plan's history), and `docs/privacy.md`.

## Global Constraints

- **Earlier rules still bind:**
  - K_MIN = 5, the counted-person rule, aggregate_only never named, safe vocabulary;
  - every write route calls `session.commit()` explicitly, because `get_session` never commits;
  - durability is proven through a separate `Session(test_engine)` or a commit spy;
  - R6: a claim-pending person can view but not edit;
  - `uv run python -m …`; `app/_pgdriver.py` is left untouched;
  - vitest 3 / vite 6 pinned, with `.npmrc` legacy-peer-deps;
  - first-load JS ≤150 kB per route;
  - `check:slop` and `check:contrast` pass;
  - at 375px `scrollWidth ≤ 375`; tap targets ≥44px; focus rings; one `role=alert` per form; no `dangerouslySetInnerHTML`.
- **Student:** a signed-in account whose person has `batch_year >= current UTC year`, checked at read time. Visibility can be either value.
- **Claim-pending person:** may call Gap Radar `GET`, but every path write (target, roadmap, share) returns 409 with the existing `CLAIM_WAITING` message, `"Your claim is waiting for staff approval."`.
- **Gap Radar source:** only `role_pathway(session, "CSE", role_key)`, with lists `courses`, `internships`, `skills` and `project_domains`. It never queries seniors' events directly. A hidden role (`LookupError`) and a `suppressed` result both give `available=False` with the notice `"Fewer than 5 seniors have reached this role yet — pick a broader role or check back later."`.
- **Gap copy** never shows a score or grade. Its pattern is `"{pct}% of seniors who became {role} had {item}."`, plus a "You have this" tick for items the student already has.
- **Limits:**
  - roadmap: at most 30 steps per student;
  - step title: ≤120 characters, stripped, non-empty;
  - note: ≤500 characters;
  - status: `planned`, `doing` or `done`.
- **Sharing:**
  - default off;
  - stored as `ConsentPurpose.proctor_sharing` in the consent ledger;
  - withdrawing hides the student from proctor views immediately.
- **USN source:**
  - a `person_contact` USN is used if one exists;
  - otherwise the USN typed into `student_usn`;
  - a typed USN that matches another person's `person_contact` or `student_usn` USN in the branch gives 409 `"This USN is already linked; ask your department."`.
- **Proctor access:**
  - the signed-in account's email (normalized) must match a `proctor` row;
  - otherwise the response is 404, the same as staff routes;
  - staff use `/api/staff/proctors/{id}/view`, which shows exactly what that proctor sees;
  - staff cannot mark a discussion.
- **Proctors see:**
  - **sharing mentees:** sheet name, sheet batch ("—" if blank), the account's display name, target role, top 3 gaps (excluding items already in the roadmap), roadmap done/total, "Last updated their path" (latest target or roadmap change), and last discussed;
  - **non-sharing mentees:** sheet name, sheet batch and `"Not shared yet"` only.
- **Erasure:**
  - deletes `student_target`, `roadmap_step`, `student_usn`, `proctor_block` and `proctor_mentee` rows with the student's USN;
  - the USN is suppressed through `suppress_person` (Phase 4), extended to cover `student_usn`;
  - the proctor import skips suppressed USNs as `"Erased — skipped"`.
- **Demo:** `python -m app.seed --demo` refuses when `ENV=production`, is additive and idempotent, and uses fixed `@example.com` demo emails.

## Review Focus

1. **A proctor seeing anything about a non-sharing or blocked student, or about students who aren't their mentees.** This includes a student who withdraws sharing mid-session. Pinned in Task 4.
2. **A student typing someone else's USN.** It must hit the 409 conflict. If it gets through, "Not my mentee" must detach the student and block them. Pinned in Tasks 3 and 4.
3. **A target role that becomes hidden or suppressed after an erasure.** The student sees the notice, the proctor row shows "Target has too few seniors yet", and nothing crashes. Pinned in Tasks 2 and 4.
4. **Erasure leaving proctor-side traces, and a re-import of the sheet bringing them back.** Pinned in Tasks 3 and 5.
5. **Gap Radar showing any item or percentage the role page doesn't.** Compare the two responses. Pinned in Task 2.

---

## File Structure

```
backend/alembic/versions/0008_proctor_loop.py           # Task 1
backend/app/models.py                                   # + StudentTarget, RoadmapStep, StepStatus, StudentUsn, Proctor, ProctorMentee, ProctorBlock; ConsentPurpose.proctor_sharing (Task 1)
backend/app/path/__init__.py, students.py               # is_student, path_person, student_usn_for (Task 1)
backend/app/path/gap_radar.py, schemas.py, routes.py    # target + Gap Radar (Task 2)
backend/app/path/roadmap.py, sharing.py                 # roadmap CRUD, share switch + USN (Task 3)
backend/app/proctor/__init__.py, matching.py, views.py, routes.py   # proctor access, mentee list/detail, discuss, block (Task 4)
backend/app/proctor/importer.py, import_routes.py, templates/       # proctor sheet import + staff view (Task 5)
backend/app/pilot/erase.py, profile/service.py, profile/routes.py, pilot/stats.py   # erasure, export, stats (Tasks 3, 5)
backend/app/seed.py                                     # --demo (Task 8)
backend/tests/test_path_model.py, test_gap_radar.py, test_roadmap.py, test_sharing.py, test_proctor_view.py, test_proctor_import.py, test_seed_demo.py
frontend/lib/api.ts                                     # path + proctor types/calls (Tasks 6–7)
frontend/components/MyPath.tsx, GapRadar.tsx, Roadmap.tsx, ShareWithProctor.tsx, SetTargetButton.tsx (Task 6)
frontend/app/me/page.tsx, app/roles/[roleKey]/page.tsx  # Task 6
frontend/app/proctor/page.tsx, app/proctor/[menteeId]/page.tsx, components/ProctorMentees.tsx, ProctorMenteeDetail.tsx, StaffProctors.tsx (Task 7)
frontend/components/SiteHeader.tsx, app/staff/page.tsx  # Task 7
frontend/e2e/proctor.spec.ts, docs/demo-script.md, docs/privacy.md, deploy/README.md, README.md   # Task 9
```

---

### Task 1: Data model and student helpers

**Files:**
- Modify: `backend/app/models.py`
- Create: `backend/alembic/versions/0008_proctor_loop.py`, `backend/app/path/__init__.py`, `backend/app/path/students.py`
- Test: `backend/tests/test_path_model.py`

**Interfaces:**
- **Consumes:** `Person`, `Account`, `Entity`, `Branch`, `PersonContact`, `ConsentPurpose`, `normalize_usn` and `is_valid_usn` (`app/pilot/usn.py`), and `claim_pending(session, person_id) -> bool` (`app/profile/service.py`, from Phase 4).
- **Produces:**
  - Models, using the existing `_enum` helper style:
    - `StepStatus(StrEnum)`: `planned`, `doing`, `done`.
    - `StudentTarget`: `person_id` (PK, FK person CASCADE), `role_entity_id` (FK entity), `updated_at`.
    - `RoadmapStep`: `id`, `person_id` (FK CASCADE), `title` String(120), `entity_id` (FK entity SET NULL, nullable), `kind` String(20) nullable, `status` StepStatus default `planned`, `note` String(500) nullable, `position` int, `created_at`, `updated_at`, `done_at` nullable.
    - `StudentUsn`: `person_id` (PK, FK CASCADE), `branch_id`, `usn` String(20), with `UniqueConstraint(branch_id, usn)`.
    - `Proctor`: `id`, `branch_id`, `email` String(320), `name` String(200), `created_at`, with `UniqueConstraint(branch_id, email)`.
    - `ProctorMentee`: `id`, `proctor_id` (FK CASCADE), `branch_id`, `usn` String(20), `mentee_name` String(200), `mentee_batch_year` int nullable, `last_discussed_at` nullable, with `UniqueConstraint(branch_id, usn)`.
    - `ProctorBlock`: `proctor_id` (FK CASCADE) and `person_id` (FK CASCADE), with PK (`proctor_id`, `person_id`).
    - `ConsentPurpose.proctor_sharing`.
  - In `app/path/students.py`:
    - `is_student(person: Person, today: date | None = None) -> bool`
    - `path_person(session, account) -> Person`, which returns the account's person or raises `PathError(404, "Create your profile first.")`
    - `require_student(session, account) -> Person`, which raises `PathError(403, "My path is for current students.")` for non-students
    - `require_path_writer(session, account) -> Person`, which is `require_student` plus `PathError(409, CLAIM_WAITING)` when the claim is pending
    - `student_usn_for(session, person_id) -> str | None`, which returns the `person_contact.usn` if one exists, otherwise `student_usn.usn`
    - `class PathError(Exception)` with `status` and `detail`

- [ ] **Step 1: Write failing tests**

```python
def test_is_student_includes_final_year():
    assert is_student(Person(batch_year=2026), today=date(2026, 12, 10))
    assert not is_student(Person(batch_year=2025), today=date(2026, 12, 10))

def test_student_usn_prefers_person_contact(session, ...): ...  # contact usn wins over student_usn
def test_one_proctor_per_usn(session, ...): ...                 # duplicate (branch, usn) ProctorMentee → IntegrityError
def test_student_rows_cascade_on_person_delete(session, ...): ... # target, steps, student_usn, blocks gone
def test_require_path_writer_blocks_pending(session, ...): ...   # PathError 409 CLAIM_WAITING
```

- [ ] **Step 2: Run them and confirm they fail.** Run `cd backend && uv run python -m pytest -q tests/test_path_model.py`; it fails with an ImportError.
- [ ] **Step 3: Implement** the models, the migration (with a working downgrade) and `students.py`.
- [ ] **Step 4: Migrate and run the suite.** Run `uv run python -m alembic upgrade head && uv run python -m alembic downgrade -1 && uv run python -m alembic upgrade head`, then `uv run python -m pytest -q`. Everything must pass.
- [ ] **Step 5: Commit.** Message: `feat(db): proctor loop data model`.

### Task 2: Target role and Gap Radar API

**Files:**
- Create: `backend/app/path/gap_radar.py`, `backend/app/path/schemas.py`, `backend/app/path/routes.py`
- Modify: `backend/app/main.py` (add the router)
- Test: `backend/tests/test_gap_radar.py`

**Interfaces:**
- **Consumes:**
  - `role_pathway()` and `list_roles()` (`app/pathway/service.py`);
  - `privacy.entity_refs()`;
  - Task 1 helpers;
  - `current_account`.
- **Produces:**
  - Schemas (in `app/path/schemas.py`):
    - `GapItem(list: Literal["courses","internships","skills","project_domains"], key: str, name: str, people: int, share: float, has: bool, in_roadmap: bool)`
    - `GapRadarResult(target_role_key: str | None, target_role_name: str | None, available: bool, notice: str | None, cohort_size: int | None, items: list[GapItem], gaps: list[GapItem], top_gaps: list[GapItem])`
      - `items` holds every row.
      - `gaps` holds the rows with `has=False`, sorted by share descending and then name.
      - `top_gaps` is the first 3 gaps where `in_roadmap=False`.
  - `gap_radar(session, person) -> GapRadarResult`
  - `usable_target_roles(session, branch_code="CSE") -> list[RoleSummary]`: roles whose pathway is neither hidden nor suppressed.
  - `set_target(session, person, role_key) -> None`: 422 `"Pick a role from the list."` if the role isn't in `usable_target_roles`.
  - Routes:
    - `GET /api/me/path`: returns the `GapRadarResult`. Any person can call it, claim-pending ones included; non-students get 403.
    - `GET /api/me/path/roles`: returns the usable roles.
    - `PUT /api/me/path/target` with body `{role_key}`: requires `require_path_writer`, commits, and bumps the "last updated" time (`student_target.updated_at`).

- [ ] **Step 1: Write failing tests**

```python
def test_gap_radar_matches_role_page_rows(...):
    # every GapItem (list, key, people, share) appears in role_pathway(...) for the same role; no extra items
def test_has_marks_students_own_items(...): ...           # student with a course event → that row has=True, not in gaps
def test_gaps_sorted_by_share_then_name(...): ...
def test_top_gaps_skip_items_in_roadmap(...): ...
def test_hidden_or_suppressed_target_gives_notice(...):
    assert r.available is False and r.notice == "Fewer than 5 seniors have reached this role yet — pick a broader role or check back later."
def test_target_must_be_usable_role(...): ...             # 422 message
def test_non_student_403_and_pending_cannot_set_target(...): ...   # 403 "My path is for current students."; 409 CLAIM_WAITING
def test_set_target_commits(...): ...                     # durable via separate Session(test_engine)
```

- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_gap_radar.py`.
- [ ] **Step 3: Implement.** A student's own entity ids come from their events: `entity_id`, `org_entity_id` and EventSkill. Map entity ids to row keys through `Entity.key`.
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit.** Message: `feat(api): target role and Gap Radar`.

### Task 3: Roadmap, sharing switch and erasure

**Files:**
- Create: `backend/app/path/roadmap.py`, `backend/app/path/sharing.py`
- Modify: `backend/app/path/routes.py`, `backend/app/path/schemas.py`, `backend/app/pilot/erase.py` (`suppress_person` also covers `student_usn`), `backend/app/profile/service.py` (`erase_account` deletes path and proctor rows), and `backend/app/profile/routes.py` (export includes path data)
- Test: `backend/tests/test_roadmap.py`, `backend/tests/test_sharing.py`

**Interfaces:**
- **Consumes:** Task 1 helpers, the consent-ledger helpers in `profile/service.py` (`_grant` or `record_profile_consents` — follow the existing pattern for granting and withdrawing a purpose), `suppress_person`, `normalize_usn` and `is_valid_usn`.
- **Produces:**
  - `RoadmapStepOut(id, title, entity_id, kind, status, note, position, done_at)`.
  - Routes (all writes go through `require_path_writer`, commit, and bump `last_path_update`):
    - `GET /api/me/roadmap`
    - `POST /api/me/roadmap` with body `{title, entity_id?, kind?, note?}`:
      - adds to the end;
      - the 31st step returns 422 `"Your roadmap can hold 30 steps."`;
      - a duplicate `entity_id` returns 409 `"Already in your roadmap."`
    - `PATCH /api/me/roadmap/{id}` with body `{title?, status?, note?}`; changing to `done` sets `done_at`.
    - `POST /api/me/roadmap/{id}/move` with body `{direction: "up"|"down"}`
    - `DELETE /api/me/roadmap/{id}`
    - A step that belongs to someone else returns 404.
  - `last_path_update(session, person_id) -> datetime | None`: the maximum of `student_target.updated_at` and every `roadmap_step.updated_at`.
  - `ShareStateOut(sharing: bool, usn_known: bool, usn_source: Literal["department","you"] | None, proctor_name: str | None, notice: str | None)`:
    - `notice` is `"Your department hasn't listed a proctor for you yet."` when sharing is on and no unblocked sheet row matches.
    - The USN itself is never returned.
  - `GET /api/me/share` returns the share state.
  - `PUT /api/me/share` with body `{sharing: bool, usn?: str}`:
    - Turning sharing on without a known USN and without `usn` gives 422 `"Enter your USN to share with your proctor."`.
    - An invalid USN gives 422 `"Not a valid VTU USN (e.g. 4JN19CS001)."`.
    - A USN conflict gives 409 `"This USN is already linked; ask your department."`.
    - Turning on records the `proctor_sharing` consent. Turning off withdraws it.
  - `is_sharing(session, person_id) -> bool`: true when there is an active, un-withdrawn `proctor_sharing` consent.
  - **Erasure** (staff erase and self erase): deletes `student_target`, `roadmap_step`, `student_usn` and `proctor_block` for the person, and deletes `proctor_mentee` rows whose USN equals the person's USN. `suppress_person` writes the HMAC of the `person_contact` USN or, failing that, of the `student_usn` USN.
  - **Export:** the `/me` data download includes `target`, `roadmap` and `usn_linked: bool`.

- [ ] **Step 1: Write failing tests**
  - **Roadmap:**
    - create, list, update and move;
    - the 30-step cap message;
    - the duplicate-entity message;
    - `done_at` is set when a step becomes done;
    - another user's step returns 404;
    - a pending claimant gets 409;
    - writes are durable (checked through a separate Session);
    - `last_path_update` moves forward after each write.
  - **Sharing:**
    - a person with a `person_contact` USN is not asked for one (`usn_source="department"`);
    - a self-service student must give a USN;
    - an invalid USN gives the exact message;
    - a conflicting USN gives the exact 409 message;
    - sharing on and off records and withdraws the consent;
    - the proctor name appears when a sheet row matches;
    - the notice text appears when none matches;
    - the USN never appears in any response;
    - export includes `target`, `roadmap` and `usn_linked`.
  - **Erasure:** removes every path and proctor row and suppresses the USN (a later proctor import is checked in Task 5).
- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_roadmap.py tests/test_sharing.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite.** Everything must pass, including `test_data_rights.py` and `test_pilot_erase.py`.
- [ ] **Step 5: Commit.** Message: `feat(api): roadmap and proctor sharing`.

### Task 4: Proctor access and views

**Files:**
- Create: `backend/app/proctor/__init__.py`, `backend/app/proctor/matching.py`, `backend/app/proctor/views.py`, `backend/app/proctor/routes.py`
- Modify: `backend/app/main.py`, `backend/app/auth/routes.py` (`/api/me` adds `is_proctor: bool`)
- Test: `backend/tests/test_proctor_view.py`

**Interfaces:**
- **Consumes:** `gap_radar`, `is_sharing`, `last_path_update`, `student_usn_for`, the models, `current_account` and `current_staff`.
- **Produces:**
  - `current_proctor(session, account) -> Proctor`, which raises 404 if the normalized email matches no proctor in CSE. It is used as a dependency.
  - `matched_person(session, mentee: ProctorMentee) -> Person | None`: the person whose `student_usn_for` equals `mentee.usn`, who is not blocked for that proctor and who is a student.
  - `MenteeRow(mentee_id, mentee_name, batch_year: int | None, shared: bool, display_name: str | None, target_role_name: str | None, target_note: str | None, top_gaps: list[GapItem], steps_done: int | None, steps_total: int | None, last_updated: datetime | None, last_discussed_at: datetime | None)`:
    - When not shared, only `mentee_id`, `mentee_name`, `batch_year`, `shared=False` and `last_discussed_at` are filled.
    - `target_note` is `"Target has too few seniors yet"` when the Gap Radar is unavailable.
  - `MenteeDetail(row: MenteeRow, radar: GapRadarResult | None, roadmap: list[RoadmapStepOut] | None)`: `radar` and `roadmap` are None when not shared.
  - Routes:
    - `GET /api/proctor/mentees?filter=shared|not_shared|not_discussed_30d` returns `list[MenteeRow]` for the signed-in proctor's mentees only.
    - `GET /api/proctor/mentees/{mentee_id}` returns `MenteeDetail`; another proctor's mentee gives 404.
    - `POST /api/proctor/mentees/{mentee_id}/discussed` sets `last_discussed_at = now`, commits, returns 204.
    - `POST /api/proctor/mentees/{mentee_id}/not-mine` inserts `ProctorBlock(proctor_id, person_id)` for the matched person, commits and returns 204; with no matched person it gives 409 `"No student account is linked to this mentee."`.
    - `GET /api/staff/proctors` returns `[{id, name, email, mentees: int}]`.
    - `GET /api/staff/proctors/{proctor_id}/view` returns the same `list[MenteeRow]` that proctor sees.
    - `GET /api/staff/proctors/{proctor_id}/mentees/{mentee_id}` returns the same `MenteeDetail`.
    - Staff have no discuss or not-mine routes.
    - `DELETE /api/staff/proctors/{proctor_id}/blocks/{person_id}` clears a block, commits and returns 204.

- [ ] **Step 1: Write failing tests**
  - A non-proctor gets 404.
  - A proctor sees only their own mentees.
  - A non-sharing mentee row has `shared=False` and every other field is None.
  - Sharing withdrawn makes the student disappear from the detail view on the next request.
  - A blocked person is no longer matched.
  - A student whose target is now hidden gets the exact `target_note`.
  - The discussed route is durable and sets the date.
  - not-mine with no linked student gives the exact 409 message.
  - Staff view responses equal the proctor's own responses.
  - A member calling staff routes gets 403.
  - `/api/me` has `is_proctor`.
- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_proctor_view.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit.** Message: `feat(api): proctor mentee views`.

### Task 5: Proctor sheet import and stats

**Files:**
- Create: `backend/app/proctor/importer.py`, `backend/app/proctor/import_routes.py`, `backend/app/proctor/templates/proctors.csv` and `sample-proctors.csv`
- Modify: `backend/app/main.py`, `backend/app/pilot/stats.py` (new counts)
- Test: `backend/tests/test_proctor_import.py`

**Interfaces:**
- **Consumes:** the Phase 4 importer patterns (`app/pilot/importer.py`: parsing CSV and xlsx with openpyxl, `RowError`, size and row limits), `normalize_usn`, `is_valid_usn`, `usn_hmac`, `ErasedUsn` and `normalize_email`.
- **Produces:**
  - `PROCTOR_COLUMNS = ["proctor_email","proctor_name","mentee_usn","mentee_name","mentee_batch_year"]`; the last column is optional.
  - `ProctorImportPreview(proctors: int, mentees: int, matched_students: int, skipped_erased: int, errors: list[RowError])`, using the Phase 4 `RowError` shape.
  - `preview_proctor_import(session, branch_code, files)` writes nothing.
  - `commit_proctor_import(session, staff, branch_code, files)` runs as one transaction and replaces the branch's `Proctor` and `ProctorMentee` rows. It keeps `last_discussed_at` for (proctor email, usn) pairs that are still present, and keeps `ProctorBlock` rows for proctors that are still present.
  - **Validation messages:**

    | Condition | Message |
    |---|---|
    | Missing required cell | `"Required."` |
    | Bad email | `"Not a valid email."` |
    | Bad USN | `"Not a valid VTU USN (e.g. 4JN19CS001)."` |
    | Duplicate mentee USN | `"This student is listed twice (first on row N)."` |
    | Batch year not an integer in 2000..current+4 | `"Batch year must be a year like 2027."` |
    | Erased USN | skipped and counted in `skipped_erased` (no error) |

  - **Routes (staff):** `GET /api/staff/proctor-import/template/{name}` (allowlisted names), `POST /api/staff/proctor-import/preview`, `POST /api/staff/proctor-import/commit` (commits).
  - **Stats:** `PilotStats` adds `students_with_target`, `students_sharing` and `discussions_30d` (mentees with `last_discussed_at` in the last 30 days).

- [ ] **Step 1: Write failing tests**
  - Preview counts and writes nothing.
  - Each error message appears exactly as specified.
  - Re-import replaces the rows but keeps `last_discussed_at` and blocks.
  - An erased student's USN (from Task 3 erasure) is skipped as `skipped_erased`.
  - `matched_students` counts sharing students on the sheet.
  - xlsx and CSV give the same result.
  - A member gets 403.
  - The new stats counts are correct.
- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_proctor_import.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit.** Message: `feat(api): proctor sheet import`.

### Task 6: Student UI — My path, Gap Radar, roadmap and sharing

**Files:**
- Create: `frontend/components/MyPath.tsx`, `GapRadar.tsx`, `Roadmap.tsx`, `ShareWithProctor.tsx`, `SetTargetButton.tsx`
- Modify: `frontend/app/me/page.tsx` (new "My path" section in the MeSectionNav, shown only for students), `frontend/app/roles/[roleKey]/page.tsx` ("Set as my target" for signed-in students), `frontend/lib/api.ts`
- Test: `frontend/tests/GapRadar.test.tsx`, `Roadmap.test.tsx`, `ShareWithProctor.test.tsx`

**Interfaces:**
- **Consumes:** Task 2 and Task 3 routes and shapes, exactly as named.
- **Produces:**
  - **Target picker:** uses the existing `Autocomplete` pattern over `GET /api/me/path/roles`, labelled `Your target role`.
  - **GapRadar:**
    - Each list group uses a heading from the role page's list names. Each item reads `"{pct}% of seniors who became {role} had {name}."`.
    - Items the student has show a "You have this" tick.
    - Each gap has a button `"Add to my roadmap"`, which reads `"In your roadmap"` and is disabled once added.
    - When the radar is unavailable, the notice shows.
  - **Roadmap:**
    - Steps show a status control (Planned / Doing / Done), up and down buttons, a note field and Delete via `InlineConfirm` with `subject={title}`.
    - `"Add your own step"` adds a free-text step.
    - A 30-cap error shows through `FormError`.
  - **ShareWithProctor:**
    - A switch labelled `Share with my proctor`.
    - When the USN is unknown, it asks with a Field labelled `Your USN` and the hint `As on your VTU marks card, e.g. 4JN19CS001`.
    - It shows `Your proctor: {name}` or the notice.
    - It explains in one line what is shared: `Your proctor sees your target, gaps, roadmap and notes. You can turn this off any time.`
  - **Claim-pending:** controls are disabled with the existing pending notice (R6).
  - **Non-students:** no My path section.

- [ ] **Step 1: Write failing tests**
  - The exact copy strings.
  - Add-to-roadmap calls the API and flips to "In your roadmap".
  - The roadmap status change and move up/down call the right routes.
  - The 30-cap error shows a single alert.
  - The share switch asks for a USN only when it is unknown.
  - The 409 conflict message shows on the USN field.
  - Controls are disabled while pending.
  - The unavailable notice renders.
- [ ] **Step 2: Run them and confirm they fail.** Run `cd frontend && npx vitest run tests/GapRadar.test.tsx tests/Roadmap.test.tsx tests/ShareWithProctor.test.tsx`.
- [ ] **Step 3: Implement** within `/.ux-profile.md`. Rows stack on mobile.
- [ ] **Step 4: Run the checks.** Run `npm test && npm run check:slop && npm run check:contrast && npx tsc --noEmit && npm run build`. All must pass. Report first-load JS for `/me` and `/roles/[roleKey]`; both must be ≤150 kB.
- [ ] **Step 5: Commit.** Message: `feat(web): my path — target, Gap Radar, roadmap, sharing`.

### Task 7: Proctor UI and staff Proctors section

**Files:**
- Create: `frontend/app/proctor/page.tsx`, `frontend/app/proctor/[menteeId]/page.tsx`, `frontend/components/ProctorMentees.tsx`, `ProctorMenteeDetail.tsx`, `StaffProctors.tsx`
- Modify: `frontend/components/SiteHeader.tsx` (a `Proctor` link when `me.is_proctor`), `frontend/app/staff/page.tsx` (section `07 — Proctors`), `frontend/lib/api.ts`
- Test: `frontend/tests/ProctorMentees.test.tsx`, `ProctorMenteeDetail.test.tsx`, `StaffProctors.test.tsx`

**Interfaces:**
- **Consumes:** Task 4 and Task 5 routes and shapes.
- **Produces:**
  - **`/proctor`:**
    - A server page that returns `notFound()` when `/api/me` says the account is not a proctor.
    - A PageHeader `"Your mentees"`.
    - Filter chips: All / Shared / Not shared / Not discussed in 30 days.
    - Shared rows show the name (with the display name in a small note when it differs: `"Signed in as {display_name}"`), batch, target, the top 3 gaps as short lines, `Steps {done}/{total}`, `Last updated their path {relative date}` and `Last discussed {date | "—"}`.
    - Non-shared rows show `"Not shared yet"`.
  - **Detail page:**
    - Read-only Gap Radar (reusing the GapRadar component in read-only mode) and the roadmap with notes.
    - `"Mark as discussed"` sets the date and shows `Discussed today`.
    - `"Not my mentee"` opens an InlineConfirm with `verb="Remove"`.
    - A withdrawn share shows `"This student has stopped sharing."`.
  - **StaffProctors (section 07):**
    - Template links, upload, Preview, `Import N rows`, the reused Phase 4 import patterns (stored previewed files, input locked while busy), the error table and counts.
    - A proctor selector. Each proctor opens a read-only view of that proctor's mentee list.
    - Blocks are listed with a `Clear` action.

- [ ] **Step 1: Write failing tests**
  - The non-shared row shows only name, batch and "Not shared yet".
  - The filters call the right query.
  - Mark-as-discussed calls the route and updates the label.
  - Not-my-mentee needs the confirm.
  - The staff view has no discuss button.
  - Import commits only the previewed files.
  - The header shows Proctor only when `is_proctor`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the checks.** Run `npm test && npm run check:slop && npm run check:contrast && npx tsc --noEmit && npm run build`. All must pass, and `/proctor`, `/proctor/[menteeId]` and `/staff` must each be ≤150 kB.
- [ ] **Step 5: Commit.** Message: `feat(web): proctor view and staff proctor sheet`.

### Task 8: Demo seed

**Files:**
- Modify: `backend/app/seed.py`
- Test: `backend/tests/test_seed_demo.py`

**Interfaces:**
- **Consumes:** the models, `role_pathway` / `usable_target_roles`, the `seed_demo` base dataset and the consent helpers.
- **Produces:**
  - `seed_proctor_demo(session, branch_code="CSE") -> dict` returns the counts.
  - `python -m app.seed --demo` runs the base seed if the branch is empty, then `seed_proctor_demo`. It refuses when `ENV=production`.
  - **Demo data, fixed and idempotent:**
    - 4 proctors `proctor1@example.com` … `proctor4@example.com`, named `Dr. A. Rao`, `Dr. B. Shetty`, `Prof. C. Nayak`, `Prof. D. Kulkarni`;
    - 32 students `student01@example.com` … `student32@example.com`, with batch years spread over the current year to current+3, USNs `4JN{yy}CS{nnn}`, and about 8 mentees per proctor on the sheet;
    - 26 of the students share; 6 don't;
    - every target is taken from `usable_target_roles`;
    - roadmaps hold 3–8 steps with mixed statuses, some added from gaps;
    - 10 mentees have `last_discussed_at` set within the last 30 days.
  - If fewer than 2 usable roles exist, it first adds base-trusted seniors (`origin=seed`) for 2 common roles until each reaches K_MIN.

- [ ] **Step 1: Write failing tests**
  - Running it twice gives the same counts.
  - Every demo student's target is usable and their Gap Radar is available.
  - A proctor sees exactly their mentees, and 26 of the students are shared.
  - It refuses in production.
- [ ] **Step 2: Run them and confirm they fail.** Run `uv run python -m pytest -q tests/test_seed_demo.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite** and confirm everything passes.
- [ ] **Step 5: Commit.** Message: `feat(seed): proctor loop demo data`.

### Task 9: e2e, demo script and docs

**Files:**
- Create: `frontend/e2e/proctor.spec.ts`, `docs/demo-script.md`
- Modify: `docs/privacy.md`, `deploy/README.md` (a "Run a demo copy" section), `README.md`, `frontend/playwright.config.ts` (add the demo proctor and staff emails to `ADMIN_EMAILS` only where needed; proctors need no env)

**What to deliver:**
- **`proctor.spec.ts`** (desktop). Steps:
  1. A staff user uploads `sample-proctors.csv` and commits it.
  2. A student signs in, sets a target, adds a gap to the roadmap, marks a step done, and switches sharing on with a USN listed on the sheet.
  3. The proctor signs in, sees the student as shared with Steps 1/…, opens the detail page and marks the student as discussed.
  4. The student turns sharing off; the proctor detail page then shows "This student has stopped sharing."
  5. axe on `/proctor` and on `/me` "My path" finds no serious or critical issues.
  6. At 375px, `/proctor` has `scrollWidth ≤ 375`.

  Fresh-database requirement: the same as pilot.spec, stated at the top of the file.
- **`docs/demo-script.md`:** a 10-minute walkthrough for faculty, following design 6.7 step by step. It includes the demo logins, how to read sign-in links from the file outbox on the demo copy, and what to say at each screen.
- **`deploy/README.md`, "Run a demo copy":**
  - the same bundle with `ENV=development`, `EMAIL_BACKEND=file`, demo `ADMIN_EMAILS`;
  - `docker compose exec api python -m app.seed --demo`;
  - a warning never to point it at the production database.
- **`docs/privacy.md`, "Proctor sharing":** covers design 6.8 and calls 10–14 (what is shared, "Last updated their path" is not login tracking, it's off by default and can be withdrawn, the USN rules, and erasure).
- **`README.md`:** a Proctor loop section with links.

- [ ] **Step 1:** Write the spec. Reset the database (drop/recreate, migrate, seed), then run `npx playwright test e2e/proctor.spec.ts --project=desktop`. Fix what it exposes.
- [ ] **Step 2:** Write the docs.
- [ ] **Step 3: Run everything:**
  - backend: `uv run python -m pytest -q`;
  - frontend: `npm test`, `check:contrast`, `check:slop`, `npx tsc --noEmit`, `npm run build` (paste the route table);
  - `npm run e2e` and `npm run e2e:pwa` on a reset database.

  All must pass. The CI `deploy-smoke` job runs when the controller pushes.
- [ ] **Step 4: Commit.** Message: `test(e2e): proctor loop; docs: demo script, privacy`.

---

## Phase 5 exit criteria
- All suites pass, including `proctor.spec`, and CI `deploy-smoke` passes on the branch.
- A demo copy with `seed --demo` lets someone follow `docs/demo-script.md` end to end.
- Deferred: semester-aware gaps, proctor messaging and tasks, notifications, Ask the Legacy, VTU course mapping, proof uploads and trust badges.
