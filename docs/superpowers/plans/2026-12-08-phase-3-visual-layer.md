# Phase 3: Visual Layer — Campus Design System, River of Paths, Constellation & Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend tasks should also follow the `frontend-design` / `design-taste-frontend` skill guidance where available.

**Goal:** Turn the working prototype into a product with its own look — a warm, bright "campus noticeboard" design system applied to every page — and add the three Phase 3 features: the **River of Paths** (how seniors flowed from project areas → internships → first outcomes), the **Legacy Constellation** (an interactive map of roles, courses, skills and companies that ≥5 seniors share), and **search with autocomplete** over the safe vocabulary.

**Owner decisions (2026-12-08):** visual direction "Campus warm & bright", refined by the owner's inspirations (two26.studio, ellioteriksson.com, mms.inherited.band) into the **"Legacy Ledger"** concept defined in `/.ux-profile.md` (binding — read it first); Constellation = map of paths (entities only — no individual people drawn); anti-slop rules (visual-taste/anti-slop S1–S15 + the profile's banned list) are hard rules.

**Architecture:** Three new read-only, k-anonymised backend endpoints built on the existing `counted_person()` gate plus one new shared rule, `safe_entities()` (vocabulary an anonymous viewer may see). Frontend gets a token-based design system (CSS variables in `globals.css`, `next/font` Poppins + Inter, a small set of shared primitives), then every page is restyled with it. The River is SVG via `d3-sankey` (tiny); the Constellation uses `sigma` + `graphology`, lazy-loaded only on `/explore` after first paint, with an automatic list fallback on low-end devices.

**Tech Stack:** Existing stack + `pg_trgm` (Postgres contrib), `d3-sankey`, `sigma`, `graphology`, `graphology-layout-forceatlas2` (layout precomputed in a web worker or on load), `@axe-core/playwright` (dev).

**Spec:** `docs/research-and-vision.md` (§3 ★2 River of Paths, ★3 Legacy Constellation; §5 frontend budget: 375px first, ≤150 kB first-load JS, Sigma lazy on its own route); `docs/privacy.md`; Phase 1/2a/2b plans (their constraints still bind).

## Global Constraints

- All earlier constraints and rulings still bind: K_MIN = `settings.k_min` = 5; distinct-people counts; only **counted** people (`privacy.counted_person()`) in any aggregate; aggregate_only never named; min-cell rows; roles listed only if ≥K people or a counted public holder; branch scoping; `uv run python -m …`; `app/_pgdriver.py` untouched; frontend `.npmrc` legacy-peer-deps, vitest 3 / vite 6 pinned.
- **Safe vocabulary rule** (`privacy.safe_entities(branch_id)`): an entity may be shown to a non-staff viewer (search, autocomplete, River node, Constellation node) only if ≥ K_MIN **counted** people in that branch have an event referencing it (as `entity_id`, `org_entity_id`, or via `EventSkill`), **or** it is a role with ≥1 counted `public_campus` holder in that branch. Everything else is invisible — including free text typed by uncounted or few people.
- **Flow / edge rule:** any link (River) or edge (Constellation) is returned only if ≥ K_MIN counted people share it; withheld ones are counted in `hidden_links` / `hidden_edges` (integers only, never names).
- River stages (per counted graduate, exactly):
  1. **Project area** = `project_domain` name of their earliest project event (lowest semester, then id) with semester ≤ 6; none → "No project yet".
  2. **Internship** = company **segment** label of their earliest internship, using the same labels as the pathway's `company_segments` rows (e.g. "Service", "Product", "GCC", "Startup", "Core", "Govt / PSU", "Academia"); none → "No internship".
  3. **First outcome** = label of their **earliest** outcome event (role name / "Higher studies" / "Other paths"), not latest.
  Any stage value held by < K_MIN people at that stage becomes "Other".
- Constellation: nodes = safe entities of kinds role, course, skill, company, project_domain with `people` (counted, distinct); edges = pairs of node entities co-held by ≥ K_MIN counted people; cap: top **120 nodes** by people and top **360 edges** by people; ties by name.
- Search: `GET /api/search?q=&branch_code=CSE&kinds=role,course,skill,company,project_domain&limit=10`; `q` 1–60 chars after strip; ranking = prefix match on normalized key first, then `similarity(lower(name), lower(q))` (pg_trgm, threshold 0.25), then people desc, then name; only safe entities; `people` returned as None below K_MIN (role-with-public-holder case).
- **Design tokens, typography, motion, components and banned list: exactly as in `/.ux-profile.md`** (Paper `#F8EFE6`, Ink `#1E1A17`, Path orange `#E4572E` for the path line / highlights / display words ≥24px only, Maroon/Teal/Violet/Ochre chart categories, dark-mode set, 6px/10px radii, border-first depth). Success `#2F7D4F`, danger `#B42318`. Chart palette order: `["#E4572E","#8A1C2B","#2F7D79","#6C4AB6","#B7791F","#4D7C0F"]`. All text/background pairs must meet WCAG AA (4.5:1 body, 3:1 large) — verified by a script in Task 4.
- Typography: display **Bricolage Grotesque** (700–800), body **Inter** (400/500/600), labels **JetBrains Mono** (500, uppercase, 12px) via `next/font/google` with `display: "swap"`.
- **Anti-slop gate:** no `backdrop-filter`, `conic-gradient`, multi-hue `linear-gradient`, `background-clip: text`, `border-radius` > 10px, glow/heavy shadows, decorative pills on static text, icons in inputs (except search/clear), cartoon illustrations, or blocking preloaders anywhere in `frontend/` — enforced by `scripts/check-slop.mjs` (Task 4) in CI-style `npm run check:slop`.
- Every page: 375px with `scrollWidth ≤ 375`; tap targets ≥ 44px; visible focus rings; `prefers-reduced-motion` respected; no `dangerouslySetInnerHTML`.
- First-load JS ≤ **150 kB** per route; `/explore`'s graph bundle is loaded via `next/dynamic` with `ssr:false` after first paint and does not count toward first load.
- axe-core: **zero serious/critical** violations on `/`, `/roles`, `/roles/[role]`, `/twins`, `/explore`, `/login`, `/me` (signed in).

## Review Focus

1. **Free-text leakage through search/autocomplete/River/Constellation** — a course or company typed by 1–4 people (or by uncounted people) must never appear. Pinned in Tasks 1–3.
2. **Small flows** — a River link or Constellation edge of 4 people must be withheld even when both endpoints are large. Pinned in Tasks 2–3.
3. **Bundle budget** — Sigma/graphology must not leak into other routes' first-load JS. Pinned in Task 8.
4. **Contrast in both themes** — saffron on white fails AA for small text; primary buttons must use dark text on saffron. Pinned in Task 4.
5. **Restyle regressions** — existing e2e/unit selectors (labels, button names, copy strings) must keep working or be updated deliberately. Pinned in Tasks 5–6 and 10.

---

## File Structure

```
backend/app/
  privacy.py                         # + safe_entities() (Task 1)
  alembic/versions/0005_trigram.py   # pg_trgm + GIN index on lower(entity.name) (Task 1)
  search/__init__.py, schemas.py, service.py, routes.py      # Task 1
  explore/__init__.py, schemas.py, river.py, constellation.py, routes.py   # Tasks 2–3
backend/tests/test_search.py, test_river.py, test_constellation.py
frontend/
  app/globals.css, app/layout.tsx                            # tokens, fonts, theme (Task 4)
  components/ui/{Button,Card,Badge,Field,PageHeader,EmptyState,Stat,ThemeToggle}.tsx  # Task 4
  components/SiteHeader.tsx, components/MobileNav.tsx        # Task 4
  app/page.tsx (landing), app/roles/**, app/twins/**, app/login, app/auth/verify, app/offline  # Task 5
  app/me/**, app/vouch, app/claim, app/staff + their components  # Task 6
  components/River.tsx, components/RiverTable.tsx            # Task 7
  app/explore/page.tsx, components/Constellation.tsx (client, dynamic), components/ConstellationList.tsx  # Task 8
  components/SearchBox.tsx, components/Autocomplete.tsx, app/search/page.tsx  # Task 9
  lib/api.ts (types+functions), lib/device.ts (low-end detection)
  scripts/check-contrast.mjs                                 # Task 4
  tests/*.test.tsx, e2e/visual.spec.ts, e2e/a11y.spec.ts     # Task 10
docs/privacy.md, README.md                                   # Task 10
```

---

### Task 1: Safe vocabulary + search API (pg_trgm)

**Files:** Create `backend/alembic/versions/0005_trigram.py`, `backend/app/search/{__init__,schemas,service,routes}.py`; modify `backend/app/privacy.py`, `backend/app/main.py`; test `backend/tests/test_search.py`.

**Interfaces:**
- `privacy.safe_entities(branch_id: int) -> Select` — subquery of `entity.id` meeting the Safe vocabulary rule (one definition; reused by Tasks 2–3).
- `SearchHit(kind: EntityKind, key: str, name: str, people: int | None, href: str | None)` — `href` = `/roles/{key}` for roles, else None.
- `GET /api/search` per Global Constraints → `list[SearchHit]`; unknown branch → 404; bad `kinds` value → 422; `q` empty/over 60 → 422.
- Migration 0005: `CREATE EXTENSION IF NOT EXISTS pg_trgm`; `CREATE INDEX ix_entity_name_trgm ON entity USING gin (lower(name) gin_trgm_ops)`; downgrade drops the index (leave the extension). If the bundled Postgres lacks pg_trgm, STOP and report BLOCKED (don't silently fall back).

- [ ] **Step 1: Write the failing tests**:
  - `test_search_prefix_and_fuzzy`: seed CSE; `q="mach"` returns "Machine Learning" (course) first; `q="machne lerning"` (typo) still returns it.
  - `test_search_hides_small_vocabulary`: a course typed by 3 counted people → absent; same course after 2 more counted holders → present with `people == 5`.
  - `test_search_hides_uncounted_vocabulary`: 6 self-service unvouched members add course "Secret Club" → absent.
  - `test_search_role_with_public_holder`: role held by 2 counted people, 1 public → present with `people is None` and `href == "/roles/<key>"`.
  - `test_search_kinds_filter_and_limit`, `test_search_validation` (q "", 61 chars, bad kind → 422; unknown branch → 404).
  - `test_safe_entities_counts_skills_and_orgs`: a skill held only via EventSkill by 5 counted people is safe; a company held only as `org_entity_id` by 5 counted people is safe.
- [ ] **Step 2:** Run `cd backend && uv run python -m pytest tests/test_search.py -v` → FAIL.
- [ ] **Step 3:** Implement (migration round-trip on the dev DB; re-seed after).
- [ ] **Step 4:** `uv run python -m pytest -q` → all PASS.
- [ ] **Step 5:** Commit `feat(search): k-safe vocabulary search with trigram matching`.

### Task 2: River of Paths API

**Files:** Create `backend/app/explore/{__init__,schemas,river}.py`, `backend/app/explore/routes.py`; modify `main.py`; test `backend/tests/test_river.py`.

**Interfaces:**
- `RiverNode(id: str, stage: Literal[1,2,3], label: str, people: int)`; `RiverLink(source: str, target: str, people: int)`; `RiverResult(branch_code, total_people: int | None, nodes: list[RiverNode], links: list[RiverLink], hidden_links: int, suppressed: bool, highlight_role_key: str | None)`.
- `GET /api/branches/{code}/river?role_key=` → `RiverResult`. Population = counted graduates (≥1 outcome event) of the branch. If population < K_MIN → `suppressed: true`, empty lists, `total_people: None`. Stage values per Global Constraints; node id = `f"{stage}:{label}"`. Links stage1→stage2 and stage2→stage3 only if ≥K_MIN people; nodes with no remaining link are dropped. `role_key` (optional, must be a listed role else 404) sets `highlight_role_key` — no filtering, the client highlights that role's stage-3 node and its incoming links.
- Pure function `build_river(rows: list[tuple[str,str,str]], k_min: int) -> (nodes, links, hidden_links)` in `river.py`, unit-testable without a DB.

- [ ] **Step 1: Write the failing tests**: pure-function tests (Other-folding at each stage; link of 4 withheld and counted in hidden_links while both endpoints ≥5; nodes without links dropped; deterministic ordering); API tests on the seed (non-empty, every link ≥5, sum of stage-1 node people ≤ total_people, uncounted members don't change the result, aggregate_only people included in counts but no names anywhere, earliest-outcome rule, unknown role_key → 404, small branch → suppressed).
- [ ] **Step 2–4:** RED → implement → full suite GREEN.
- [ ] **Step 5:** Commit `feat(explore): k-anonymised River of Paths`.

### Task 3: Constellation API

**Files:** Create `backend/app/explore/constellation.py`; modify `explore/schemas.py`, `explore/routes.py`; test `backend/tests/test_constellation.py`.

**Interfaces:**
- `ConstellationNode(id: str /* f"{kind}:{key}" */, kind, key, name, people: int, href: str | None)`; `ConstellationEdge(source, target, people)`; `ConstellationResult(branch_code, nodes, edges, hidden_edges: int, suppressed: bool)`.
- `GET /api/branches/{code}/constellation` → computed over counted people; nodes = safe entities with people ≥ K_MIN (roles with only a public holder are NOT nodes here — nodes need ≥K); co-occurrence edges via one SQL query over (person_id, entity_id) pairs (direct + org + skill), aggregated in Python; caps per Global Constraints (apply node cap first, then edges among kept nodes). Population < K_MIN → suppressed.
- Response cached in-process for 60 s keyed by branch (simple `functools`-style TTL dict) — document it; tests can bypass via a `refresh=True` internal arg.

- [ ] **Step 1: Write the failing tests**: edge of 4 withheld (`hidden_edges ≥ 1`); node below 5 absent; caps respected (synthetic 200 entities); uncounted people don't affect counts; deterministic output; JSON contains no person names; role nodes have `href`.
- [ ] **Step 2–4:** RED → implement → full suite GREEN; report response time on the seed (`time` of one call) in the report.
- [ ] **Step 5:** Commit `feat(explore): k-anonymised constellation graph`.

### Task 4: Design system, fonts, theme, header

**Files:** Modify `frontend/app/globals.css`, `frontend/app/layout.tsx`, `frontend/components/SiteHeader.tsx`; create `frontend/components/ui/{Button,Card,Badge,Field,PageHeader,EmptyState,Stat,ThemeToggle}.tsx`, `frontend/components/MobileNav.tsx`, `frontend/scripts/check-contrast.mjs`; tests `frontend/tests/ui/*.test.tsx`.

**Behaviour:**
- Replace the shadcn greyscale variables with the `/.ux-profile.md` tokens (light `:root`, dark `.dark` class + `prefers-color-scheme` default), mapping to the existing `--color-*` theme names so current utility classes keep working; add `--chart-1..6`, `--path` (path orange), `--rule`, and font variables `--font-display`, `--font-sans`, `--font-mono`.
- Add `scripts/check-slop.mjs` (+ `npm run check:slop`): scans `frontend/app`, `frontend/components`, `frontend/app/globals.css` for the Anti-slop gate patterns and exits non-zero with file:line on any hit.
- Add primitives `Eyebrow` (mono uppercase label, plain text), `FileLabel` (mono "FILE 07 · ML ENGINEER · N=11" row), `PathLine` (SVG path in `--path`, draws once via `stroke-dashoffset` when scrolled into view; static under reduced motion), `RevealText` (manifesto words go muted → ink as they enter the viewport via IntersectionObserver; static ink under reduced motion; no JS layout thrash), `Marquee` (CSS animation of a list with a visible Pause/Play button, `aria-live="off"`, pauses on hover/focus and under reduced motion), `LiveMeta` (mono "SHIVAMOGGA · HH:MM" clock updating each minute, `Asia/Kolkata`).
- `ThemeToggle` (system / light / dark) stored in `localStorage` (`legacy-theme`), applied before paint with a tiny inline script in `layout.tsx` (no flash); wrap in try/catch.
- Primitives: `Button` (per profile: primary = Ink bg + Paper text with Path-orange dot on hover/focus, secondary = 1px Ink border, ghost, danger; sizes md/lg; `min-h-11`; 6px radius; focus ring), `Card` (10px radius, 1px Rule), `Badge` (only for interactive filters or true status: neutral/success/warning/danger — never decorative), `Field` (label + input/select/textarea + hint + error with `aria-describedby`), `PageHeader` (Eyebrow, display title, description, actions), `EmptyState` (display line + one sentence + verb-first Button), `Stat` (display number + mono label).
- Header: wordmark "JNNCE Legacy" in Bricolage Grotesque, `LiveMeta` (desktop only), nav Roles · Path Twins · Explore · (My profile / Staff when applicable), search box slot (Task 9), ThemeToggle; under 768px a `MobileNav` sheet (opaque Paper, 1px Rule, button `aria-expanded`, focus trap, Esc closes — no blur).
- `scripts/check-contrast.mjs` computes WCAG ratios for every token text/background pair in both themes and exits non-zero below AA; add `npm run check:contrast`.

- [ ] **Step 1: Write the failing tests**: Button variants render with correct roles/classes and remain keyboard-focusable; Field wires `aria-describedby` to hint and error; ThemeToggle cycles and persists; MobileNav opens/closes with Esc and traps focus; RevealText and PathLine render static (fully inked / fully drawn) when `matchMedia('(prefers-reduced-motion: reduce)')` matches; Marquee Pause button toggles `aria-pressed` and the animation-play-state; LiveMeta formats Asia/Kolkata time; check-contrast and check-slop both exit 0 (and check-slop exits 1 on a fixture containing `backdrop-filter`).
- [ ] **Step 2–4:** RED → implement → `npm test`, `npm run check:contrast`, `npm run build` green (report First Load JS).
- [ ] **Step 5:** Commit `feat(web): campus design system, theme and navigation`.

### Task 5: Restyle public pages + landing

**Files:** Modify `frontend/app/page.tsx` (landing), `app/roles/page.tsx`, `app/roles/[roleKey]/page.tsx`, `app/twins/page.tsx`, `app/login/page.tsx`, `app/auth/verify/page.tsx`, `app/offline/page.tsx`, `app/error.tsx`, and the components they use (`PatternList`, `ShareBar`, `SuppressedNotice`, `TwinCard`, `TwinsResults`, `ExplainerList`, `LoginForm`, `VerifyLink`).

**Behaviour:**
- Landing ("The Legacy Ledger"):
  1. Hero: mono Eyebrow "JNNCE · CSE · THE LEGACY LEDGER", display H1 over two lines "Learn from the seniors / who walked it." with "walked it." in Path orange (display size, so contrast is OK), subcopy, primary CTA "Find your Path Twins" → /twins, secondary "Explore roles" → /roles; a `PathLine` curves from the hero down through section 2.
  2. "01 — WHAT THIS IS": a `RevealText` manifesto paragraph (≤60 words, plain language, e.g. "Every senior who left JNNCE took a path — the electives they picked, the projects they built, the internships that turned into offers. This ledger keeps those paths, honestly and anonymously, so you can choose yours with evidence instead of guesswork.").
  3. "02 — HOW IT WORKS": three numbered ledger entries (Find your twins · Read the paths · Ask a senior's note) connected by the PathLine.
  4. "03 — WHERE SENIORS WENT": `Marquee` of company names from the safe vocabulary (Task 1 search over kind company, people ≥5), with Pause; hidden if fewer than 4.
  5. "04 — THE ROLES": top roles as ledger rows (mono FileLabel, role name in display, Stat people or "fewer than 5", arrow) linking to role pages.
  6. "05 — OUR PROMISE": privacy promise ("We only show patterns shared by at least 5 seniors. Names appear only for people who chose to be named.") + footer with mono metadata.
- Roles list as ledger rows (same as landing section 04, full list); role page as a "file": FileLabel ("FILE {nn} · {ROLE} · N={cohort or <5}"), display title, Stat ("Based on N seniors"), patterns as cards with ShareBar in `--path`, explainers as pull-quotes (display-italic is not available — use Inter 500 with a 2px Path-orange left rule, no quotation-mark graphics).
- Twins: Field-based form, twin cards with badges for shared items, distribution with ShareBar.
- **Keep all existing accessible names and copy strings** used by tests/e2e unless the brief explicitly changes them; update unit tests only for structure changes.

- [ ] **Step 1:** Add/adjust tests for the landing (hero copy, CTAs, teaser handles null counts) → RED.
- [ ] **Step 2–3:** Implement; `npm test` + `npm run build` green; run existing `npm run e2e` (re-seed first) — green.
- [ ] **Step 4:** Commit `feat(web): restyle public pages and new landing`.

### Task 6: Restyle account and staff pages

**Files:** Modify `app/me/**`, `app/vouch`, `app/claim`, `app/staff` and components `ProfileForm`, `ConsentFields`, `VisibilitySwitch` (inside ProfileForm), `TimelineEditor` (also split into `EventForm` + `EventList` — it is 416+ lines), `DangerZone`, `TrustStatus`, `PendingLinkResume`, `ExplainerForm`, `VouchConfirm`, `ClaimForm`, `StaffPeople`, `StaffExplainers`, `StaffClaimLinks`.

**Behaviour:** use Field/Button/Card/Badge throughout; `/me` gets a section nav (Profile · Timeline · Trust · Explainers · Your data) that becomes a horizontal chip row on mobile without overflowing; DangerZone in a danger-bordered Card; timeline event delete and published-explainer delete get an inline confirm ("Delete" → "Confirm delete"). Keep accessible names used by e2e.

- [ ] **Step 1:** Tests for the TimelineEditor split (same behaviour as before) and the inline delete confirms → RED.
- [ ] **Step 2–3:** Implement; `npm test`, `npm run build`, `npm run e2e` (re-seed; wait 60 s between staff runs) green.
- [ ] **Step 4:** Commit `feat(web): restyle account, trust and staff pages`.

### Task 7: River of Paths component

**Files:** Create `frontend/components/River.tsx` (client), `frontend/components/RiverTable.tsx`; modify `app/roles/page.tsx` (branch river under the roles list, title "How seniors' paths flowed"), `app/roles/[roleKey]/page.tsx` (river with this role highlighted), `lib/api.ts` (`getRiver`, types); `npm i d3-sankey @types/d3-sankey`. Tests `frontend/tests/River.test.tsx`.

**Behaviour:** SVG Sankey from `d3-sankey` with nodes coloured by stage (chart palette), link opacity 0.35 (0.8 for highlighted), labels with people counts; ≥768px horizontal (3 columns), <768px vertical (stages stacked top→bottom) so the page never scrolls sideways; hover/focus on a node highlights its links and shows a tooltip; keyboard: nodes are focusable buttons with `aria-label="{label}: {people} seniors"`; `RiverTable` (accessible table of links) shown below a "View as table" toggle and always available to screen readers; suppressed → SuppressedNotice; footnote "{hidden_links} smaller flows hidden to protect privacy" when > 0. Respect reduced motion (no transitions).

- [ ] **Step 1: Write the failing tests** (mock data): renders one `<path>` per link; highlighted role's links have the highlight class; vertical layout under a mocked narrow width; table toggle; footnote text; suppressed notice.
- [ ] **Step 2–3:** Implement; `npm test`, `npm run build` (report first-load for /roles and /roles/[roleKey], ≤150 kB).
- [ ] **Step 4:** Commit `feat(web): River of Paths`.

### Task 8: Legacy Constellation (/explore)

**Files:** Create `frontend/app/explore/page.tsx` (server shell: PageHeader "Legacy Constellation", explainer copy, renders `<ConstellationLoader>`), `frontend/components/ConstellationLoader.tsx` (client; decides graph vs list; `next/dynamic(() => import("./Constellation"), { ssr: false })`), `frontend/components/Constellation.tsx` (sigma + graphology + forceatlas2, run for a fixed iteration count then stop), `frontend/components/ConstellationList.tsx`, `frontend/lib/device.ts`; `npm i sigma graphology graphology-layout-forceatlas2`; add "Explore" to nav. Tests `frontend/tests/Constellation*.test.tsx` (mock sigma).

**Behaviour:** nodes sized by people, coloured by kind (role = maroon `#8A1C2B`, course = path orange `#E4572E`, skill = teal `#2F7D79`, company = violet `#6C4AB6`, project_domain = ochre `#B7791F`), on a Paper (light) / Card (dark) canvas, no glow, labels for the top 25 by people; click/tap a node → side panel (bottom sheet on mobile) with its name, kind, people and its strongest connections ("Seniors here also had: …" with counts), plus "Open role" for roles; search-to-focus input filters and zooms to a node; legend; "View as list" toggle → `ConstellationList` (grouped by kind, each with connections). Fallback to list automatically when `lib/device.ts` reports low-end (`navigator.deviceMemory ≤ 2 || hardwareConcurrency ≤ 4`), WebGL unavailable, or `prefers-reduced-motion`; user can still switch. Suppressed → notice.

- [ ] **Step 1: Write the failing tests**: loader picks list on low-end/no-WebGL; list groups by kind and shows connection counts; panel shows top connections sorted by people; "Open role" href; Constellation module is not imported by other routes (assert via a build-output check in Step 3).
- [ ] **Step 2–3:** Implement; `npm test`; `npm run build` — report first-load JS for every route and confirm `/explore` first-load ≤150 kB with sigma in a separate async chunk (paste the build table).
- [ ] **Step 4:** Commit `feat(web): Legacy Constellation explore page`.

### Task 9: Search and autocomplete

**Files:** Create `frontend/components/SearchBox.tsx` (header; combobox with listbox, debounced 200 ms, Enter → `/search?q=`), `frontend/components/Autocomplete.tsx` (reusable combobox input over `/api/search` for a given kind set), `frontend/app/search/page.tsx` (results grouped by kind; roles link to their page; others link to `/explore#node=<kind>:<key>`); modify `app/twins/page.tsx` (tag input suggests course/skill/project_domain/company), `components/TimelineEditor` EventForm name/company fields (suggest matching kind, free text still allowed), `components/SiteHeader.tsx`, `lib/api.ts` (`search`). Tests `frontend/tests/{SearchBox,Autocomplete}.test.tsx`.

**Behaviour:** WAI-ARIA combobox pattern (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, arrow keys, Esc); never shows results for < 2 chars; shows "fewer than 5" for null people; `/explore` reads `#node=` and focuses that node.

- [ ] **Step 1: Write the failing tests**: debounce (fake timers), keyboard navigation, selection callback, <2 chars no request, grouped results page.
- [ ] **Step 2–3:** Implement; `npm test`, `npm run build` green.
- [ ] **Step 4:** Commit `feat(web): search and autocomplete over the safe vocabulary`.

### Task 10: Accessibility, visual checks, e2e, docs

**Files:** Create `frontend/e2e/a11y.spec.ts`, `frontend/e2e/visual.spec.ts`; modify existing e2e specs as needed, `frontend/package.json` (`@axe-core/playwright`), `docs/privacy.md`, `README.md`.

**Behaviour:**
- `a11y.spec.ts` (desktop + mobile): axe on the routes in Global Constraints (sign in for `/me`) — zero serious/critical violations; light and dark theme.
- `visual.spec.ts` (mobile + desktop): `/`, `/roles`, `/roles/<seed role>`, `/twins` (after a search), `/explore` (list mode forced via `?view=list`), `/me` — assert `scrollWidth ≤ 375` on mobile and save full-page screenshots to `frontend/test-results/screens/` (git-ignored) for human review; River renders ≥1 link on `/roles`; Constellation (graph mode on desktop) renders a canvas and the list toggle works; search box returns "Machine Learning" for "mach".
- docs/privacy.md: Safe vocabulary rule; River and Constellation k-rules; search shows only safe vocabulary. README: theme toggle, /explore, /search, `npm run check:contrast`.

- [ ] **Step 1:** Write the specs; run (re-seed first) → fix what they expose.
- [ ] **Step 2:** Run everything: backend `uv run python -m pytest -q`; `npm test`; `npm run check:contrast`; `npm run check:slop`; `npm run build` (paste route table); `npm run e2e`; `npm run e2e:pwa`. All green.
- [ ] **Step 3:** Commit `test(e2e): accessibility and visual checks; docs for Phase 3`.

---

## Phase 3 exit criteria
- All suites green (pytest, vitest, contrast, build budgets, e2e incl. a11y/visual, PWA e2e).
- Screenshots of the key pages (mobile + desktop, light + dark) available in `frontend/test-results/screens/` for the owner to review.
- `docs/privacy.md` documents the Safe vocabulary, River and Constellation rules.
- Still deferred: the React Flow roadmap tree from the vision roadmap (the River covers the same question for now), Gap Radar, Ask the Legacy (AI), Time-Capsule Letters, Legacy Cards / Wrapped, resume → timeline, Google sign-in, multi-branch UI, staff search/pagination.
