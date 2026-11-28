# JNNCE Legacy System: Research, Differentiation and Master Roadmap

_Date: 2026-11-27 · Status: proposal, for team review · Companion: [Phase 1 plan](superpowers/plans/2026-11-27-phase-1-foundation.md)_

---

## 1. What we are building (one paragraph)

A branch-scoped "legacy" platform for JNNCE engineering students. A junior picks a target role and sees the real seniors and alumni who reached it, what they studied, built and interned at, and in what order. The platform can compare pathways, draw them as a graph, and turn them into a roadmap the student can follow. The README calls it "turning branch history into a living career guide". This document says how to make it **remarkable** and not just another alumni directory.

---

## 2. Research findings

### 2.1 The market: what exists and where it stops

| Product | What it does well | What it does not do |
|---|---|---|
| **LinkedIn Alumni tool** (since 2010 as "Career Explorer") | Filters alumni by where they live, where they work and what they do | No coursework, electives, semester timing, projects or honors. Survivorship-heavy, not branch-specific, and not verified by the college |
| **PeopleGrove** | Mentorship, affinity communities, PathwayU assessments, job boards | Built for US universities and expensive. Pathways are generic, not mined from one branch's own history |
| **Handshake** | Employer to student recruiting marketplace | Not about learning from seniors |
| **Almabase / Graduway** | Alumni relations, events, fundraising | Built for the alumni office, not for the student's decisions |
| **AlmaShines, Vaave (India)** | Alumni directories for 1,000+ Indian institutes; Vaave pitches "LinkedIn for colleges" | Directory and networking only. No course-to-career mining, no temporal "path" analytics, no verification depth |

**The gap:** nobody joins *what a student did semester by semester inside one specific curriculum* (VTU scheme, electives, mini-projects, internships) to *where they ended up*. They also don't show it honestly, with sample sizes and non-placement outcomes. That joined, temporal, verified dataset is our moat. A national platform can't build it for one branch at one college.

### 2.2 Why it matters now (India context)
- The India Skills Report 2026 puts BE/BTech employability at ~70% (CS 80%, IT 78%, Mechanical 63%). Other estimates (TeamLease 40–45%) are far lower. Students hear contradictory macro numbers. A *local, verifiable* answer ("23 of our CSE seniors went into data roles, and this is what they did") is more trustworthy.
- A NITI Aayog report (Aug 2026) found that only **8.25%** of graduates work in roles aligned with their qualifications. "Path drift" is common, so the platform must show switches and pivots, not only straight lines.
- Employers increasingly value project readiness over degrees (TeamLease, 2026). Projects and internships should be first-class data, not footnotes.
- JNNCE (NIRF 2025 via Careers360): 447 of 638 UG students were placed, with a median package of ₹3.5 LPA. Recruiters include TCS, Accenture, Wipro, Dell, Tata Elxsi and Google India. The CSE department already publishes **batch-wise placement PDFs** (2019 and 2020 batches are online). That proves institutional data exists to seed from, with permission.

### 2.3 Legal and ethical constraints (non-negotiable)
- **DPDP Rules 2025** were notified on 14 Nov 2025. Most data-fiduciary obligations (consent, security safeguards, breach notice, data minimisation) take effect ~18 months later, around May 2027. **That is right when we would launch.** So we build compliance in from day 1: purpose-specific consent, a withdrawal path, minimal fields and a consent ledger. A few first-years may be under 18, and under-18 users need verifiable parental consent. The rule: only 18+ users, or users with institution-facilitated consent, create profiles.
- **No LinkedIn scraping.** It breaches LinkedIn's terms and DPDP purpose limitation. Data enters through (a) self-submission, (b) resume upload that the owner confirms, or (c) records the department provides with permission.
- **Survivorship bias** (Nature careers column, 2021): advice from people who "made it" misleads. We show *everyone* on a path, including those who switched, went for higher studies, started companies or are still searching.
- **Small-cohort privacy:** with tiny groups, "2 of 3 went to X" identifies people. Rule: **k = 5**. Aggregate stats are hidden unless the cohort has at least 5 people, and named profiles appear only with opt-in visibility.

### 2.4 Technology findings
- **Graph storage:** for a graph of our size (thousands of nodes, 2–3 hops), Postgres with indexed recursive CTEs is enough. **Neo4j is unnecessary** and adds a second system. Add `pgvector` for embeddings (semantic search, RAG, similarity) in the same DB. Apache AGE is optional later. Postgres 19 is adding native SQL/PGQ graph queries, so the stack ages well.
- **Graph rendering:** Sigma.js (WebGL, built on graphology) handles tens of thousands of nodes smoothly. Cytoscape.js slows down past ~10k elements but has better analysis tools. Use **Sigma.js** for the big "constellation" view and **React Flow** for small, readable roadmap trees. A Sankey diagram (d3-sankey or ECharts) covers the "river of paths".
- **Resume ingestion with LLMs:** studies (ResumeBench, EMNLP 2025; ExtractBench, KDD 2026) show that *valid JSON ≠ correct fields*. In one domain, 90% of outputs were valid JSON but only 12.5% passed. **Always show the extracted fields to the owner for confirmation** and score accuracy per field.
- **AI advising:** retrieval-grounded career assistants beat ungrounded LLMs (NHSJS pilot, 2025). Students often don't check AI output critically (arXiv 2602.17671). So every AI sentence must **cite the profile or event it came from**, and the assistant must refuse when data is thin.
- **Credentials:** Open Badges 3.0 (W3C Verifiable Credentials) is the open standard for signed achievements. DigiLocker/NAD verifies academic awards with student consent but is limited to authorised verifiers. That is a phase-5 stretch through the college, not an MVP dependency.
- **Research inspiration:** CAPER (temporal knowledge graphs for career prediction) and STEP (2026, career-path recommendation from educational trajectories) validate the "time-aware path" approach. We use a simple, explainable version: nearest-neighbour matching on semester snapshots. No black-box GNN.

### 2.5 Second research pass (2026-11-27): what changed in the plan

| Finding | Consequence for us |
|---|---|
| **Superset** (formerly TnpSuite) runs placement cycles for 600+ Indian colleges. It already lets past candidates share college-moderated interview experiences | Interview experiences alone are table stakes. Our edge is the *multi-year path* behind each offer. Ask the T&P cell whether JNNCE uses Superset and whether outcome exports can seed aggregates (with consent). Position ourselves as complementary: Superset runs this year's placements; we hold the legacy across years |
| **Topmate** lists 885 software-engineering mentors in India at a median ₹506 per session, with about 25,000 paid sessions in a year | Students already pay for senior guidance. Ours is free, from their own college and syllabus, and is the stronger pitch |
| Even a small survey found that more than two-thirds of engineering students are highly confused about which job roles exist, and ~60% don't know which technologies to learn | Every role needs a plain-language explainer ("what a Data Analyst actually does all day"), ideally written by a senior in that role |
| Deloitte 2026 reports internship-to-offer conversions up ~6% year-on-year. India has 2,117 GCCs employing 2.36M people. Service firms still hire freshers at scale (Cognizant ~20k in 2026) | Record **how** people got in (`channel`: on-campus, off-campus, PPO, referral) and **what kind** of employer (`segment`: service, product, GCC, startup, core, government/PSU, academia). "Which internships turned into PPOs" becomes one of the most useful views |
| A course recommender at Berliner Hochschule für Technik matches students to the nearest graduated neighbours *at the same stage of study*. Students in its follow-up study trusted and understood the explanations | This directly supports Path Twins and its "students like you" explanation. No clear winner between set and ranked-list presentation, so show a ranked list with the shared items visible |
| In plain Jaccard, a core course everyone takes (DBMS) counts as much as a rare elective | Use **IDF-weighted Jaccard** so rare, choice-revealing items (electives, project domains, internships) drive the match |
| Recommender research evaluates with **leave-one-out** | Build an offline harness from Phase 1: hide each graduate's outcome, ask their twins, and measure how often the twins' majority outcome matches, against a "most common role" baseline. Publish the number on an About page |
| Georgia State's GPS Advising: >90% of the cost was advisers, not the model, and alerts were "the catalyst for a conversation" | The software should *start conversations*. Phase 4 adds a **Proctor view** (VTU colleges already assign faculty proctors) so a mentor sees a mentee's saved roadmap and gaps |
| Postgres FTS can't handle typos, and pg_trgm gives trigram fuzzy matching. Meilisearch is better at instant, faceted search but adds a service | Use Postgres FTS + pg_trgm through Phase 5. Move to Meilisearch only if search-as-you-type becomes central |
| Indian students are overwhelmingly on smartphones, and in one Maharashtra study 42% reported slow internet as their main limitation | **Mobile-first and light:** server-rendered pages, a small JS budget, a PWA shell, a Constellation that falls back to a list on weak devices, and WhatsApp-friendly link previews |
| Spotify Wrapped spreads because it is personal, built for sharing and playful (quizzes, "races") | Legacy Cards become an annual **"Legacy Wrapped"** at graduation, made for Instagram and WhatsApp stories |
| Alumni volunteer to "give back", out of affinity and for relationships. Time is the scarce resource | Ask for asynchronous, low-effort contributions (letters, two-minute confirmation) before live mentoring, and recognise them visibly ("12 juniors are following your path") |

---

## 3. What makes it stand out: the signature features

The principle: **every feature answers "what should *I* do *next semester*?" with evidence from *real people in my own branch*.**

### ★ 1. Path Twins: "Seniors who were exactly where you are"
The killer feature. A student enters their current state: semester, electives taken, skills, projects, internships, and optionally a CGPA band. The system finds the 5 seniors whose profiles **at the same semester** were most similar, then shows what those seniors did *next* and where they ended up.
> "At Sem 5, you look like Ananya (2021), Rohit (2022) and 3 others. 4 of 5 did a summer internship in Sem 6. 3 are now in data roles."

No competitor does this, because nobody else has semester-stamped records. It is explainable (it shows the overlapping items), and it is cheap: similarity on sets of entities, no ML training needed. Matching uses **IDF-weighted Jaccard**, so rare choices count more than core courses. A leave-one-out harness measures accuracy against a naive baseline in every release.

### ★ 2. River of Paths (honest Sankey)
A flow diagram: *Sem 3–4 electives → Sem 5–6 projects/internships → first job → current role.* Branch widths are real counts. Every flow includes the "other" outcomes too: switched fields, higher studies, startups, still searching. Every chart shows **n** and suppresses cohorts below k = 5. Honesty is the feature.

### ★ 3. Legacy Constellation
The branch drawn as a night sky in WebGL (Sigma.js). Batches form rings. Each person is a star, sized by verified achievements, and stars cluster by career domain. Pick a role and its constellation lights up, with lines to the courses, companies and skills its people share. This is the wow moment for demos and open days. Progressive reveal keeps it readable.

### ★ 4. Ask the Legacy (grounded AI with receipts)
Students ask in plain language ("Which electives did seniors in cybersecurity take?"). Answers are built **only** from verified records in our DB through RAG over pgvector. Each sentence has clickable citations to the profiles and events behind it, and the answer shows the cohort size. If there are fewer than 5 supporting people, it says so and doesn't extrapolate. This addresses the hallucination risk the research flagged.

### ★ 5. Time-Capsule Letters
Alumni write (or record as a 60-second voice note) a short letter tagged with *"read this in Sem N if you want role R"*. Juniors see letters when their own semester and target match. It's low effort for alumni and has a big emotional payoff, which makes it the hook that drives contribution.

### ★ 6. Gap Radar
Compare a student's skills, courses and projects against the cohort that reached the target role: "73% of seniors in ML roles had a deployed ML project; you have none." Each gap links to a concrete next step that seniors actually took, such as the course they did, the type of project they built or the internship they held.

### ★ 7. Trust Ladder (verification depth)
Four tiers, shown as a badge on every record:
`self_reported` → `peer_vouched` (2 batchmates confirm) → `staff_verified` (T&P or faculty) → `document_verified` (offer letter or certificate checked).
Stats can be filtered to "verified only". This answers the README's main risk, data quality, in a way that is visible to users.

### ★ 8. VTU-aware curriculum mapping
Course names and codes change between VTU schemes (2018 → 2021 → 2022). A course-equivalence table maps *"18CS71 AI&ML" ≈ "21AI54" ≈ "22CS5xx"*, so a 2025 junior learns from a 2019 senior's choices. A national platform can't easily copy this local knowledge.

### ★ 9. Legacy Cards (growth loop)
Each verified alumnus gets an auto-generated, shareable card (an Open Graph image): *"Class of 2022 · ECE → Embedded Engineer at Tata Elxsi · 3 juniors followed my path"*. Alumni share it on LinkedIn and WhatsApp, which recruits more contributors. A "followed my path" counter gives alumni recognition, the incentive the cold-start research recommends.

### ★ 10. Two-minute contribution
An alumnus uploads a resume PDF. An LLM extracts a draft timeline, the alumnus confirms or edits each field, and it's done. A WhatsApp-shareable claim link lets the department invite named alumni. Low friction is the only way through cold start.

### ★ 11. Doorways: how people actually got in
For each role, show the entry channels (on-campus, off-campus, PPO from an internship, referral) and the employer segments (service, product, GCC, startup, core, government). Highlight **internship → PPO chains**: "6 seniors converted a Sem 7 internship into a full-time offer, and these are the companies." This lens is specific to Indian hiring, and generic platforms don't model it.

### ★ 12. Proctor loop (nudges that start conversations)
A student's saved roadmap and Gap Radar can be shared with their faculty proctor. The proctor sees a short mentee list showing target role, top gaps and last activity. Following the Georgia State lesson, the platform prompts conversations and doesn't automate decisions.

### ★ 13. Role explainers by seniors
Each role page opens with "a day in this job", written by a verified senior in that role, along with the honest stats. This targets the role confusion most students report.

### Later, after traction
- **What-if simulator:** toggle an elective and watch the outcome distribution of similar seniors shift, labelled clearly as correlation, not causation.
- **Ask-a-senior office hours:** opt-in, rate-limited questions to alumni.
- **Open Badges 3.0 export** for verified honors, and DigiLocker/NAD verification through the college.
- Multi-branch, then multi-college.

---

## 4. Cold-start strategy (the real risk)

1. **The platform as the first producer:** seed *aggregate* data (company counts per batch) from public, department-published placement lists. These are aggregate only, so they don't create personal profiles without consent.
2. **Marquee users first:** recruit 30–50 alumni from 3–4 recent batches through faculty and the T&P cell. Give each a Legacy Card and a "founding contributor" badge.
3. **Final-years as producers:** final-year students fill their own timelines while records are fresh, and the department can make this part of the placement-season workflow.
4. **Value before volume:** the Path Twins and River views must look good with ~60 people. The demo dataset (Phase 1) proves the UX before real data arrives.
5. **Launch moment:** a live Constellation reveal at a department event.

---

## 5. Architecture

```
Next.js 15 (App Router, TS, Tailwind, shadcn/ui)
   ├─ React Flow (roadmaps) · Sigma.js (constellation) · ECharts (Sankey/charts)
   └─ calls → FastAPI (Python 3.12)
                ├─ domain services: pathway, twins, gap, trust, ingestion
                ├─ AI: embeddings + RAG (pgvector), resume extraction (LLM, user-confirmed)
                └─ PostgreSQL 16 + pgvector  (single datastore; recursive CTEs for graph)
Object storage (S3-compatible) for proofs/voice notes · Auth: Google OAuth restricted to college domain + magic link for alumni
Deploy: Vercel (web) + Railway/Render/Fly (API + Postgres) · Docker compose for local dev
Observability: Sentry + PostHog (self-host or EU/IN region), no third-party ad trackers
```

**AI layer specifics (verified against current Claude API docs):**
- Default model: **Claude Opus 5.5** (`claude-opus-5-5`, $4 / $20 per million input/output tokens, 1M context). Claude Haiku 5.5 (`claude-haiku-5-5`, $0.10 / $0.50) is far cheaper. Switching resume extraction to it is a team decision, made only after measuring per-field accuracy on a labelled sample of ~30 resumes.
- **Resume extraction** sends the PDF as a `document` block and uses **structured outputs** (`output_config.format`, through `client.messages.parse()` with a Pydantic schema). Every field still goes to the owner for confirmation. A backfill of many resumes goes through the **Message Batches API** at 50% cost.
- **Ask the Legacy** passes the retrieved verified records as `document` blocks with **citations enabled**, so every sentence carries `cited_text` that points back to a record. Citations and structured outputs can't share one request (the API returns a 400), so extraction and Q&A stay separate calls.
- Keep the system prompt and tool list byte-stable and use **prompt caching**. Always check `stop_reason` (including `refusal`) before reading content, and enable server-side `fallbacks: "default"`.
- **Embeddings** come from a separately chosen embedding model, stored in pgvector. Prefer one that runs on our own server, so student records aren't sent to another third party.

**Frontend budget:** design for a 375px-wide phone first. Keep key routes server-rendered with ≤ 150 KB of compressed first-load JS, and lazy-load Sigma.js only on the Constellation route.

**Why FastAPI rather than NestJS:** the insight, AI and analytics layer is Python (pandas, scikit-learn, LLM SDKs). One backend language removes a service boundary.

**The key data-model decision:** every course, project, internship, job, honor, certification and higher-study item is a row in **one `event` table**. Each row has a `kind`, an optional `semester` (1–8), dates, a link to a canonical `entity` (course, company, role, skill, and so on) and a `verification` tier. Path Twins, the Sankey and the graph all become queries over one timeline. See the Phase 1 plan for the schema.

---

## 6. Master roadmap (team of 4–5, part-time, AI-assisted)

| Phase | Weeks | Outcome | Signature features delivered |
|---|---|---|---|
| **1. Foundation & first slice** | 1–3 | Repo, DB schema (with channel and segment), demo dataset, Role Pathway API + page (with Doorways), IDF-weighted Path Twins, leave-one-out evaluation harness, mobile-first pages | Path Twins, Doorways v0, honest stats (k = 5) |
| **2. Profiles & contribution** (split: 2a privacy gate + magic-link sign-in + profiles + data rights; 2b Google sign-in, resume extraction, claim links, role explainers, PWA) | 4–6 | Auth (college Google + alumni magic link), profile timeline editor, consent ledger, claim links, resume → confirmed timeline, role explainers, PWA shell | Two-minute contribution, consent, role explainers |
| **3. Visual layer** | 7–9 | River of Paths Sankey, roadmap tree (React Flow), Constellation (Sigma.js, list fallback), search and filters (Postgres FTS + trigram) | River, Constellation |
| **4. Trust, moderation & proctors** | 10–11 | Trust Ladder, peer vouching, staff review queue, report flow, proof uploads, proctor mentee view | Trust Ladder, Proctor loop |
| **5. Intelligence** | 12–14 | Embeddings, Ask the Legacy (cited RAG), Gap Radar, VTU course-equivalence admin | Ask the Legacy, Gap Radar, VTU mapping |
| **6. Growth & launch** | 15–16 | Time-Capsule Letters, Legacy Cards and "Legacy Wrapped" (OG images), analytics, load/a11y testing on a low-end Android phone over a throttled 3G profile, launch event | Letters, Cards |

Each phase ends with a demo to real students and a written retro. Later phases get their own detailed plans in `docs/superpowers/plans/`, written when the previous phase closes, so they use what was learned.

### Success metrics (sharpened from the README)
- **North star:** weekly students who view a Path Twins or Pathway result *and* save a roadmap step.
- Supply: verified alumni timelines (target 60 by launch, 150 after one semester); share of events at ≥ peer_vouched.
- Quality: share of resume-extracted fields accepted without edits; AI answers with all sentences cited (target 100%); Path Twins leave-one-out hit rate is above the most-common-role baseline (tracked every release).
- Conversations: proctor views opened per mentee per semester.
- Loop: Legacy Card shares, and claim-link conversion.

### Top risks → mitigations
| Risk | Mitigation |
|---|---|
| Cold start / no contributions | §4 plan; demo dataset; Letters and Cards as incentives |
| Bad data | Trust Ladder; owner-confirmed extraction; verified-only filter |
| Privacy / DPDP | Consent ledger from Phase 2; k = 5; visibility opt-in; data minimisation; no scraping |
| Misleading advice | Show n; include non-placement outcomes; cited AI that refuses when data is thin |
| Graph confusion | Small React Flow trees by default; Constellation is "explore mode" only |
| Scope creep | Phase gates; signature features are fixed, the "Later" list stays later |

---

## Sources
- LinkedIn Alumni: https://blog.linkedin.com/2013/01/30/start-mapping-your-career-with-linkedin-alumni · https://techcrunch.com/2010/10/03/linkedin-targets-college-students-with-career-path-data-visualizations
- PeopleGrove / Handshake / Almabase: https://prentus.com/alternatives/peoplegrove · https://www.g2.com/compare/almabase-vs-peoplegrove · https://www.guideflow.com/blog/alumni-engagement-software
- Indian platforms: https://almashines.com · https://telanganatoday.com/hyderabad-based-startup-vaave-making-alumni-connect-easy
- Employability: https://news.careers360.com/india-skills-report-2026-cs-computer-science-it-engineer-top-jobs-mba-employment-decline-ai-ml-bfsi-fmcg-pharma-women-hiring · https://www.businesstoday.in/india/story/only-8-25-graduates-in-jobs-matching-their-degrees-niti-aayog-report-flags-skills-gap-551623-2026-08-27 · https://news.careers360.com/jobs-hiring-need-project-skills-vs-degrees-online-courses-teamlease-team-lease-ceo-founder-btech-nasscom-ai-iit-data-management/amp
- JNNCE: https://www.careers360.com/colleges/jawaharlal-nehru-national-college-of-engineering-shimoga/placement · https://www.jnnce.ac.in/jnndemo/cseeditor/resources/2020_batch.pdf
- DPDP: https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf · https://www.orfonline.org/expert-speak/dpdp-rules-and-the-future-of-child-data-safety · https://www.livelaw.in/articles/dpdp-child-data-rules-demand-edtech-platforms-555317
- Survivorship bias & small-cell privacy: https://www.nature.com/articles/d41586-021-02634-z.pdf · https://support.gouconnect.com/articles/data-privacy-sample-size-protections-for-student-outcomes-data
- Graph tech: https://www.sigmajs.org · https://github.com/cytoscape/js-graph-lib-comparison/blob/master/README.md · https://markaicode.com/vs/neo4j-vs-postgres/ · https://nevrai.pages.dev/blog/postgresql-as-graph-database
- Resume extraction: https://aclanthology.org/2025.emnlp-main.1626 · https://arxiv.org/html/2602.12247 · https://arxiv.org/abs/2510.09722v1
- AI advising: https://nhsjs.com/?p=26125 · https://arxiv.org/pdf/2602.17671 · https://arxiv.org/html/2511.20653
- Career-path research: https://arxiv.org/html/2408.15620v2 · https://arxiv.org/pdf/2607.11722 · https://arxiv.org/pdf/2006.13864
- Credentials: https://www.imsglobal.org/spec/ob/v3p0/impl · https://nad.digilocker.gov.in/faq
- VTU 2022 scheme example: https://www.mcehassan.ac.in/assets/departments/CS/syllabus/3rd_Year_Scheme_and_Syllabus-2024-25.pdf
- Second pass: https://joinsuperset.com/lp/university · https://www.peoplematters.in/article/campus-recruitment/recruiting-on-campus-cut-the-workload-by-more-than-half-with-superset-29775 · https://topmate.io/experts/software-engineering · https://www.edtechreview.in/research/student-career-jobs-employability-survey/ · https://www.thepeoplesboard.com/recruitment/campus-hiring-statistics-india-2026/ · https://deloitte.com/in/en/about/press-room/india-s-campus-talent-landscape-pivots-to-skill-based-hiring-as-86-percent-of-employers-adopt-ai-in-recruitment--deloitte-india.html · https://educationaldatamining.org/edm2022/proceedings/2022.EDM-posters.77/index.html · https://scitepress.org/PublishedPapers/2024/126349 · https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5560696/ · https://arxiv.org/pdf/2602.19698 · https://www.npr.org/sections/ed/2016/10/30/499200614/how-one-university-used-big-data-to-boost-graduation-rates · https://typesense.org/docs/guide/postgres-typesense-migration-fts.html · https://www.meilisearch.com/docs/resources/comparisons/postgresql · https://ijip.in/articles/application-usage-patterns/ · https://sproutsocial.com/insights/spotify-wrapped/ · https://deepblue.lib.umich.edu/bitstream/handle/2027.42/116669/lcguzman_1.pdf · https://business.oregonstate.edu/blog/alumni/different-way-give-back
- Cold start: https://knowledge.insead.edu/entrepreneurship/eight-ways-launch-successful-platform-business · https://commons-os.github.io/patterns/seeding-strategy/
