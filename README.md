# JNNCE_Legacy_System
# Branch Legacy and Career Pathway Platform

A branch-specific legacy and career discovery platform for engineering students.

## Overview

Students often struggle to decide what to do in engineering, which roadmap to follow, which seniors to learn from, what courses matter, what projects help, and what jobs are realistically reachable.

This project solves that by building a **visual legacy system** for one engineering branch first. It helps students explore:

* seniors and alumni from their branch,
* what courses they completed,
* what projects and internships they did,
* what jobs they got,
* what honors and achievements they earned,
* and what career paths are most reliable for a target role.

The goal is to make it easier for students to discover a real roadmap by learning from people who have already walked the path.

---

## Getting started

Prerequisites: Python 3.12 with [uv](https://docs.astral.sh/uv/), and Node 22+ (tested on Node 24). Run the commands in order.

Note: every Python tool is run as `python -m ...` (for example `uv run python -m alembic`) because the `.exe` shims (`alembic.exe`, `uvicorn.exe`) can be blocked by Windows Application Control. The Docker path (`docker compose up -d db`) is provided but unverified, since Docker needs WSL.

On Windows, if Application Control blocks psycopg's binary DLL, the backend automatically falls back to psycopg's pure-Python mode using pgserver's bundled libpq (`app/_pgdriver.py`); no setup needed.

### Backend (`backend/`)

```
cd backend
uv sync
uv run python scripts/dev_db.py start
uv run python -m alembic upgrade head
uv run python -m app.seed
uv run python -m uvicorn app.main:app --port 8000
```

In another terminal, from `backend/`:

```
uv run pytest
uv run python -m app.twins.evaluate --semester 6
```

### Frontend (`frontend/`)

```
cd frontend
npm install
npm run dev
npm test
npx playwright install chromium
npm run e2e
```

### Signing in during development

Sign-in is passwordless. Open `/login`, enter any email, and the API sends the link. With the default `console` email backend the link is printed in the API log. With `EMAIL_BACKEND=file` it is written as JSON to `backend/.outbox` (override with `EMAIL_OUTBOX_DIR`). The link opens a "Continue as ..." page; click the button to finish signing in. See `docs/privacy.md` for what is stored and what is needed before deployment.

#### Making yourself staff in development

Staff can verify profiles, issue claim links and moderate explainers. The role is granted the first time an email signs in, if it is listed in `ADMIN_EMAILS` (comma-separated) in `backend/.env` (or the API's environment). Set it before you first sign in with that address:

```
ADMIN_EMAILS=you@example.com
```

Restart the API, sign in, and a "Staff" link appears in the header, leading to `/staff`:

* **Profiles**: filter Pending / Verified / All, and Verify or Unverify a profile. Self-service profiles only count toward statistics once staff verify them or a batchmate vouches for them.
* **Explainers awaiting review**: Publish or Reject role explainers.
* **Claim links**: enter a pre-loaded person's ID (shown as `#id` in the list) to create a one-time link, valid for 14 days, that lets that person claim their profile after signing in.

An account that already exists when its email is added to `ADMIN_EMAILS` is not promoted retroactively. Removing an email from `ADMIN_EMAILS` revokes staff access immediately (after an API restart): staff endpoints answer 403 and `/api/me` reports the member role.

#### Email delivery

The default `console` backend only prints links, so real sign-in emails need an SMTP provider. Set `EMAIL_BACKEND=smtp` plus `SMTP_HOST`, `SMTP_FROM`, and (as the provider requires) `SMTP_PORT` (default 587), `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_STARTTLS` (default true) in `backend/.env`. The API refuses to start if `SMTP_HOST` or `SMTP_FROM` is missing. A failed send is logged (error type and recipient domain only) and the request-link endpoint still returns 202. This stays off until a provider is chosen.

`npm run e2e` runs the trust, claim and explainer flows on desktop and a 375px mobile viewport; its API gets two staff emails through `ADMIN_EMAILS`. Staff sign-in is rate limited to one link per email per minute, so wait a minute before re-running it. `npm run e2e:pwa` builds the app and checks the installable shell and offline page against a production server on port 3100 (service workers do not register in `npm run dev`).

#### Pages, theme and checks

* **Theme**: the header's theme toggle switches System / Light / Dark; the choice is kept in `localStorage` (`legacy-theme`) and applied before first paint.
* **`/explore`**: the Legacy Constellation, a graph of roles, courses, skills, companies and project areas joined where at least 5 seniors share both. It draws with WebGL (sigma, loaded only on this page) and falls back to a list on low-end devices, without WebGL2, or under reduced motion; "View as list" / "View as graph" switches, and `/explore?view=list` opens the list directly.
* **`/search`**: the header search box suggests roles, courses, skills, companies and project areas as you type (2+ characters); Enter opens `/search?q=...` with the results grouped by kind. It only searches the safe vocabulary (see `docs/privacy.md`).
* **`npm run check:contrast`** checks every design-token text/background pair for WCAG AA in both themes; **`npm run check:slop`** checks the source against the design profile's banned patterns (`.ux-profile.md`).
* `npm run e2e` also runs axe accessibility checks (`e2e/a11y.spec.ts`: no serious or critical violations on the key pages, light and dark, desktop and 375px) and `e2e/visual.spec.ts`, which saves full-page screenshots to `frontend/test-results/screens/` (git-ignored) for review. The e2e dev server runs with `NEXT_TEST_PROXY=1` so a spec can stand in a server-side API response; if you reuse a dev server you started yourself, start it the same way.

`npm install` works because `.npmrc` sets `legacy-peer-deps`. `npm run dev` serves on port 3000 and needs the API on port 8000. `npm run e2e` starts the API and web servers itself, but needs the dev database running, migrated and seeded (the `legacy` database, seed 42).

---

## Problem Statement

Information about engineering career paths is usually scattered across:

* senior students,
* alumni,
* WhatsApp groups,
* resumes,
* LinkedIn profiles,
* random advice,
* and disconnected college records.

Because of this, students do not have a clear way to answer questions like:

* Which seniors went into a specific role?
* What did they study?
* What projects did they build?
* Which internships helped them most?
* What courses are actually worth doing?
* What path is best for my target job?

This platform turns that scattered knowledge into a structured and visual branch legacy system.

---

## Project Goal

Build a web platform that allows a student to:

1. select their branch,
2. choose a career goal or target role,
3. find seniors or alumni who reached that role,
4. view their academic and career journey,
5. compare multiple possible pathways,
6. and follow a reliable roadmap.

---

## Initial Scope

This project starts with **one engineering branch only**.

That first branch will include:

* student profiles,
* alumni profiles,
* course history,
* project history,
* internship history,
* job outcomes,
* achievements and honors,
* visual roadmap exploration,
* and admin verification.

---

## Core Features

### 1. Branch Dashboard

A branch landing page that shows:

* branch overview,
* number of students and alumni,
* popular career paths,
* branch achievements,
* notable seniors,
* and legacy summaries.

### 2. Student and Alumni Profiles

Each profile can include:

* name,
* batch,
* branch,
* degree details,
* courses completed,
* projects,
* internships,
* skills,
* certifications,
* job role,
* company,
* achievements,
* and external links.

### 3. Roadmap Discovery

A student can choose a target role such as:

* software engineer,
* data analyst,
* ML engineer,
* cybersecurity analyst,
* product analyst,
* or core engineering role.

The platform then shows:

* seniors who reached that role,
* their course patterns,
* their project patterns,
* their internship patterns,
* and common skills needed.

### 4. Visual Career Graph

A graph-based representation of relationships between:

* students,
* courses,
* projects,
* internships,
* jobs,
* honors,
* and achievements.

### 5. Search and Filters

Search by:

* name,
* role,
* company,
* batch,
* course,
* project domain,
* skill,
* or achievement.

### 6. Honors and Achievements

Show:

* toppers,
* contest winners,
* hackathon winners,
* research contributors,
* high-value internships,
* placements,
* and branch-wide accomplishments.

### 7. Verification and Trust

Profiles can be marked as:

* verified,
* pending,
* or unverified.

Admins or coordinators can review and approve submissions to keep the data reliable.

---

## Workflow

```mermaid
flowchart TD
    A[Student Opens Platform] --> B[Select Branch]
    B --> C[Choose Target Role]
    C --> D[Search Seniors and Alumni]
    D --> E[View Profiles]
    E --> F[See Courses, Projects, Internships, Jobs]
    F --> G[Compare Pathways]
    G --> H[Visualize Career Graph]
    H --> I[Select Best Roadmap]
    I --> J[Save and Follow Path]
    D --> K[Admin Verified Records]
    K --> L[Update Legacy Database]
    L --> D
```

---

## Recommended Tech Stack

### Frontend

* **Next.js**
* **React**
* **TypeScript**
* **Tailwind CSS**
* **ShadCN UI** or **Material UI**
* **D3.js**, **Cytoscape.js**, or **React Flow** for graph visualization

### Backend

* **FastAPI** or **NestJS**
* **REST APIs**
* **JWT-based authentication**
* **Role-based access control**

### Database

* **PostgreSQL** for core data
* Optional later: **Neo4j** for graph-heavy relationships

### Search

* PostgreSQL full-text search for MVP
* Elasticsearch/OpenSearch later if needed

### AI / Insight Layer

* Python
* pandas
* NumPy
* scikit-learn
* embeddings or LLM-based summaries later

### File Storage

* AWS S3
* Cloudinary
* or similar object storage

### Deployment

* Frontend: Vercel
* Backend: Render / Railway / Fly.io / AWS
* Docker for containerization

### Monitoring

* Sentry
* PostHog
* Google Analytics
* Prometheus/Grafana later

---

## System Modules

* Authentication
* User Management
* Branch Dashboard
* Student Profiles
* Alumni Profiles
* Course Records
* Project Records
* Internship Records
* Job Outcome Records
* Achievement and Honors
* Search and Discovery
* Graph Visualization
* Admin Verification
* Analytics and Insights

---

## Data Model Overview

Core entities include:

* Branch
* Degree
* Student
* Alumni
* Batch
* Course
* Skill
* Project
* Internship
* Job
* Company
* Achievement
* Honor
* Certification
* Role
* Roadmap
* Relationship / Connection
* Verification Status
* Source / Proof
* Admin Review Record

Example relationships:

* Student completed Course
* Student built Project
* Student did Internship
* Student got Job
* Student earned Honor
* Student is connected to Senior
* Course contributes to Role
* Project supports Skill

---

## Development Plan

### Phase 1: Planning

* define branch scope,
* define user roles,
* finalize data fields,
* sketch wireframes,
* define MVP features.

### Phase 2: Data and Backend Foundation

* set up database,
* create authentication,
* build profile APIs,
* create branch APIs,
* create admin APIs.

### Phase 3: Frontend Foundation

* login screens,
* branch dashboard,
* profile pages,
* search pages,
* admin panel.

### Phase 4: Discovery and Search

* role-based search,
* batch filters,
* course filters,
* company filters,
* project filters.

### Phase 5: Visualization

* graph view,
* roadmap tree,
* timeline view,
* comparison view.

### Phase 6: Insights

* common roadmap patterns,
* senior recommendations,
* course-to-role mappings,
* summary generation.

### Phase 7: Verification and Moderation

* admin approval flow,
* report and review system,
* trust indicators.

### Phase 8: Testing and Release

* unit tests,
* integration tests,
* UI tests,
* demo dataset,
* deployment,
* feedback collection.

---

## Development Time Estimate

This depends on team size, skill level, and how much AI assistance is used.

### For a Student Team Using AI Assistance

* **Fast MVP:** 6 to 8 weeks
* **Solid MVP:** 8 to 12 weeks
* **Polished prototype:** 12 to 16 weeks

### Estimated by Team Size

* **3–4 students:** 10 to 14 weeks
* **5–7 students:** 8 to 12 weeks

### Assumptions

* one branch only,
* part-time student development,
* AI used for coding support, debugging, documentation, and boilerplate generation,
* no huge enterprise integrations in v1.

---

## MVP Features

### Must Have

* branch dashboard
* student/alumni profiles
* course/project/internship/job tracking
* search and filters
* roadmap discovery
* visual graph
* admin verification

### Nice to Have Later

* AI-generated roadmap summaries
* mentor matching
* resume export
* comments/discussions
* multi-branch support
* advanced graph intelligence

---

## Risks

### Data Quality

If the records are wrong or incomplete, the platform loses trust.

**Mitigation:** verification, admin review, source links.

### Scope Creep

Adding too many features too early can delay the project.

**Mitigation:** keep v1 limited to one branch.

### Graph Complexity

Interactive visualizations can become hard to build and confusing to use.

**Mitigation:** keep the visuals clean and progressively reveal detail.

### Adoption

Students may not contribute unless the platform is clearly useful.

**Mitigation:** make the value obvious through search, roadmap discovery, and alumni examples.

---

## Success Metrics

* number of profiles added,
* number of verified alumni,
* number of roadmap searches,
* number of users exploring senior paths,
* number of profile views,
* number of roadmap saves,
* and engagement with the visual graph.

---

## Future Roadmap

After the first branch is working well, future versions can add:

* more branches,
* mentor matching,
* AI roadmap generation,
* personalized suggestions,
* resume-building support,
* skill gap analysis,
* interview preparation links,
* and stronger analytics.

---

## Final Outcome

A student should be able to open the platform, choose their branch and target role, and instantly see:

* who from their branch reached that role,
* what they studied,
* what they built,
* where they interned,
* what company they joined,
* and what roadmap they followed.

That is the core value of this platform: turning branch history into a living career guide.

---

## Suggested Repository Structure

```bash
backend/
  app/
  api/
  services/
  models/
  schemas/
  tests/

frontend/
  app/
  components/
  pages/
  lib/
  styles/

docs/
infra/
README.md
```

---

## License

Choose a license based on your project needs.

---

## Contributing

This project can be extended by adding:

* verified profile submissions,
* better graph visualization,
* more accurate roadmap recommendations,
* stronger search,
* and richer analytics.

## Deployment

The college server runs the whole platform in Docker (Postgres, API, web, HTTPS and nightly backups). Install, configure, update and restore steps are in [deploy/README.md](deploy/README.md) and [deploy/RESTORE.md](deploy/RESTORE.md). Questions for the college IT team are in [docs/college-it-questions.md](docs/college-it-questions.md).

## Pilot

Department staff import graduates, send claim invites and approve claims from the staff page. The step-by-step guide is [docs/pilot-runbook.md](docs/pilot-runbook.md); data handling is described in [docs/privacy.md](docs/privacy.md).

## Proctor loop

Current students pick a target role, see what seniors who reached it had (Gap Radar), keep a roadmap, and can share it with their proctor. Proctors, named on a department sheet, see their mentees' shared paths and log when they have discussed one. Sharing is off by default and can be withdrawn at any time.

* **Staff:** load the proctor sheet in the staff console, section "07 — Proctors" (template: `backend/app/proctor/templates/proctors.csv`, sample: `sample-proctors.csv`). The import refuses to save while any row has an error.
* **Students:** "My path" on `/me`.
* **Proctors:** the "Proctor" link in the header, `/proctor`. Access is by the email on the sheet.
* **Demo copy:** `python -m app.seed --demo` adds 32 fake students, 4 proctors and their mentees (never on production). See "Run a demo copy" in [deploy/README.md](deploy/README.md) and follow [docs/demo-script.md](docs/demo-script.md).
* **Privacy:** see "Proctor sharing" in [docs/privacy.md](docs/privacy.md).
* **Design:** [docs/superpowers/specs/2026-12-10-phase-5-proctor-loop-design.md](docs/superpowers/specs/2026-12-10-phase-5-proctor-loop-design.md).

## Legacy Cards and letters

Alumni can share what they did first, and write to the juniors who come after them. Both are opt-in and moderated.

* **Legacy Card:** an alumnus who shows their profile publicly gets a one-page card at `/card/{slug}` (name, class, first role and company, or higher studies) with a share image. They copy the link, share it on WhatsApp or download the image from "Your Legacy Card" on `/me`, and can turn it off at any time (the old link then stops working).
* **Letters:** an alumnus writes up to 3 letters to juniors, each opening in a chosen semester. Staff publish or reject them in the staff console, section "08 — Letters". Signed-in students read the letters that have opened on the role page ("Letters from seniors") and in My path.
* **Staff release USN:** in the proctor section, staff can release a USN a student typed that is held by the wrong account.
* **Demo copy:** `python -m app.seed --demo` also adds two public alumni (cards at `/card/demoalumni01` and `/card/demoalumni02`) and three published letters; follow the "Cards and letters" add-on in [docs/demo-script.md](docs/demo-script.md).
* **Launch check:** `npm run launch-check` in `frontend/` runs Lighthouse on the key pages; results and the owner's phone check are in [docs/launch-check.md](docs/launch-check.md).
* **Privacy:** see "Legacy Cards" and "Letters" in [docs/privacy.md](docs/privacy.md).
* **Design:** [docs/superpowers/specs/2026-12-12-phase-6-growth-launch-design.md](docs/superpowers/specs/2026-12-12-phase-6-growth-launch-design.md).
