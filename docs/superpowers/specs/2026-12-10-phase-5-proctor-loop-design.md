# Phase 5: Proctor Loop — Design

**Status:** awaiting owner approval, 2026-12-10.
**Goal set by the owner:** something strong to show faculty and staff at the pilot launch demo.

## 1. Intent

Faculty at VTU colleges are already assigned as proctors to groups of students, and the department already runs that system. This phase plugs JNNCE Legacy into it. A student:
1. picks a target role;
2. sees what seniors who reached that role had and they don't yet (**Gap Radar**);
3. saves next steps (a **roadmap**).

The student can then share this with their proctor. The proctor sees each mentee's target, top gaps, roadmap progress and last activity. That turns a proctor meeting into "Let's talk about the ML internship you're missing" rather than "How are your studies going?".

This follows the research lesson behind the roadmap's Proctor loop: software should start a conversation with a mentor, not make the decision.

**Success means:**
- At the demo, a faculty member signs in and sees a mentee list with real-looking targets, gaps and progress.
- They open a mentee and understand within seconds what to talk about.
- Staff see that setting it up takes one spreadsheet.

## 2. Goals, non-goals, anti-goals

**Goals**
1. **Target role:** a student (signed-in member whose batch year is in the future) picks one target role from the safe role list.
2. **Gap Radar:** for the target role, show the role page's k-safe pattern rows (courses, internships, skills, project areas). Mark the items the student already has. Rank the rest as gaps by the share of seniors who had them.
3. **Roadmap:**
   - A student saves steps, either from a gap ("Add to my roadmap") or as free text.
   - Each step has a status: planned, doing or done.
   - The student can add a note, reorder steps and delete them.
4. **Sharing with the proctor:** a "Share with my proctor" switch, off by default. It is recorded in the consent ledger as a new purpose, can be withdrawn at any time, and withdrawing hides the data from the proctor immediately.
5. **Proctor sheet import:** staff upload a sheet with columns proctor email, proctor name, mentee USN and mentee name. It uses the Phase 4 pattern: template, preview, row errors, idempotent commit. Re-importing replaces the assignments.
6. **Proctor view (`/proctor`):** for a signed-in account whose email is a proctor in the sheet, the mentee list shows:
   - name and batch;
   - target role, top three gaps, roadmap progress (done/total) and last active, if shared;
   - otherwise "Not shared yet".

   A mentee detail page is read-only: gaps, roadmap and notes. A **"Mark as discussed"** button records the date of the last conversation.
7. **Demo copy:** a sample dataset with seniors, about 30 students who have targets, roadmaps and sharing switched on, and about 4 proctors with mentees, loadable on a non-production instance. It is documented as "how to run the demo".

**Non-goals**
- Semester-aware gaps ("by semester 5, …"), which would need more real data before small-group hiding stops hiding most rows.
- Proctors editing a student's roadmap, assigning tasks, or messaging inside the app. Conversation happens in person.
- Ask the Legacy, VTU course mapping, proof uploads and trust badges.
- Notifications or email nudges to students or proctors.

**Anti-goals** (failures even if the feature works)
- A proctor sees anything about a student who hasn't switched sharing on, apart from the name and batch the department already gave them.
- A proctor sees students who aren't their mentees.
- Gap Radar exposes any count or item that the role page doesn't. It must add no new inference about fewer than 5 seniors.
- Students feel judged. Gap copy must be framed as "seniors often had", never as "you're missing" or a score.
- Setting it up needs more from staff than one spreadsheet.

## 3. Constraints

- All earlier rules still bind:
  - K_MIN = 5 and the counted-person rule;
  - aggregate_only seniors are never named;
  - safe vocabulary;
  - every write route commits explicitly;
  - rate limits;
  - Legacy Ledger design profile;
  - first-load JS ≤ 150 kB;
  - 375 px with no page overflow;
  - axe reports no serious or critical violations.
- **Gap Radar data source:** exactly the existing `role_pathway()` result for the target role, which is already k-safe and has suppressed and hidden rows. Gap Radar never queries seniors' events directly.
- **The student's own items:** taken from their own timeline events (courses, internships, skills, project areas), matched to role-page rows by entity key.
- **The proctor sheet** is department data. Mentee USNs are stored staff-only, following the `person_contact` rules. Erasing a student removes their links.
- **Sharing is per student.** Default off, recorded as a consent purpose, revocable.

## 4. Approaches considered (Gap Radar)

| Option | Trade-off | Outcome |
|---|---|---|
| **Role-page numbers** (existing k-safe pathway rows minus what the student already has) | Reuses reviewed privacy rules, adds no new inference, fastest to build. Not tied to the student's semester | **Chosen by owner** |
| Semester-aware cohorts | More compelling in a demo and more useful for timing. On real data most cells would be hidden by small-group suppression, and it needs new privacy analysis | Not chosen, revisit once real data volume allows |

Proctor linking options were also considered: a department sheet, students picking their proctor, or proctors inviting mentees. The owner chose the **department sheet**.

## 5. Decisions already made (owner, 2026-12-10)

- Phase purpose: a pilot launch demo for faculty and staff.
- Feature set: target role, Gap Radar, roadmap, proctor view.
- Proctor–mentee links come from a department sheet.
- Gap Radar uses the role-page numbers.

## 6. Design

### 6.1 Data model (one migration)

- **`student_target`:**
  - `person_id` (PK, FK person, CASCADE);
  - `role_entity_id` (FK entity);
  - `updated_at`.

  One target per student, changeable.
- **`roadmap_step`:**
  - `id`, `person_id` (FK person, CASCADE);
  - `title` (≤ 120);
  - `entity_id` (nullable FK entity: set when the step was added from a gap);
  - `kind` (nullable; one of course, internship, skill, project_domain, other);
  - `status` (planned, doing, done);
  - `note` (≤ 500, nullable);
  - `position` (int);
  - `created_at`, `updated_at`, `done_at`.

  Limit: 30 steps per student.
- **`proctor`:**
  - `id`, `branch_id`;
  - `email` (unique per branch, normalised);
  - `name`;
  - `created_at`.
- **`proctor_mentee`:**
  - `proctor_id` (FK, CASCADE);
  - `branch_id`;
  - `usn` (normalised);
  - `mentee_name`;
  - `last_discussed_at` (nullable).

  Unique on (`branch_id`, `usn`): one proctor per student. Re-importing the sheet replaces all rows for the branch. `last_discussed_at` is kept when the same (proctor, usn) pair is still present.
- **`student_usn`:**
  - `person_id` (PK, FK person, CASCADE);
  - `branch_id`;
  - `usn` (normalised);
  - unique on (`branch_id`, `usn`).

  The student enters it when switching sharing on. It is staff/proctor-visible only and erased on account erase.
- **`ConsentPurpose.proctor_sharing`:** a new value in the existing consent ledger.

### 6.2 How a student is matched to a proctor

- A student switches **Share with my proctor** on. If they haven't entered their USN before, the switch asks for it (same format checks as Phase 4).
- They are then matched to the proctor whose sheet row has that USN. They see who it is: "Your proctor: Dr. A. Rao".
- If no proctor row has that USN, sharing still records consent and shows "Your department hasn't listed a proctor for you yet." The match happens automatically once the sheet is imported.
- **Spoofing risk:** a student could type someone else's USN. The worst outcome is that a proctor sees a stranger's own roadmap under a mentee's name. To handle it:
  - the proctor's detail page shows the account's display name next to the sheet name;
  - a **"Not my mentee"** action detaches that account and blocks that account from that USN.
  - The USN is unique per student account, so a second account can't claim the same USN while the first holds it. A conflict shows "This USN is already linked; ask your department."

### 6.3 Gap Radar

- `gap_radar(session, account) -> GapRadarResult` runs `role_pathway(branch, target_role)` and checks whether it is suppressed. If it is, it returns the role's notice: "fewer than 5 seniors have reached this role yet — pick a broader role or check back later".
- For each list (courses, internships, skills, project_domains), each row is marked `has` if the student's own events reference that entity (`entity_id`, `org_entity_id` or EventSkill).
- **Gaps** are rows the student doesn't have, sorted by `share` descending, then name. Each carries `in_roadmap` (true if a roadmap step already has that `entity_id`).
- **Copy:**
  - "72% of seniors who became ML Engineers had an internship at a Product company."
  - A "You have this" tick for rows the student already has.
  - Never a score or grade.
- **Top 3 gaps for proctors:** the highest-share gaps across all lists, excluding items already in the roadmap.

### 6.4 Student UI

- New `/me` section **"My path"**:
  - target role picker, an autocomplete over safe roles;
  - Gap Radar grouped by list, with "Add to my roadmap" on each gap;
  - Roadmap list: status chips, reorder, edit note, delete with InlineConfirm, "Add your own step";
  - Share switch with the USN prompt and proctor name.
- Pending claimants (R6) can view but not edit, as elsewhere.
- Role pages get a "Set as my target" action when the user is signed in as a student.

### 6.5 Proctor UI (`/proctor`)

- **Access:**
  - the signed-in account's email must match a `proctor` row;
  - staff can also open it to see everything;
  - a proctor who is also a student has no special case.

  Anyone else gets a 404, as for staff pages.
- **List:** one row per mentee from the sheet.
  - **Shared:** name, batch, target role, top 3 gaps, roadmap done/total, last active, last discussed.
  - **Not shared:** name and USN batch, with "Not shared yet".
  - Filters: shared / not shared / not discussed in 30 days.
  - Mobile: rows stack.
- **Detail:** read-only Gap Radar and roadmap with notes, **Mark as discussed** (sets today's date), and **Not my mentee**.
- Proctor pages are reachable only from a "Proctor" link in the header for proctors. A mentee who withdraws sharing disappears from the detail view immediately.

### 6.6 Staff UI

- **New staff section "Proctors":**
  - template download;
  - preview with errors (email, USN format, duplicate USN, missing name);
  - commit;
  - counts: proctors, mentees, matched students (students sharing with a USN on the sheet).
- **Pilot dashboard** gains three counts: students with a target, students sharing, and conversations logged in the last 30 days.

### 6.7 Demo copy

- **`seed` gains a `--demo` flag.** It adds:
  - about 30 student accounts (batch years in the future) with targets, mixed roadmap progress and sharing on (a few off);
  - 4 proctors with about 8 mentees each;
  - a few "last discussed" dates.

  It runs only when ENV is not production, as the seed already does.
- **`docs/demo-script.md`** is a 10-minute walkthrough for presenting to faculty, covering:
  1. staff uploads the proctor sheet;
  2. a student sets a target, sees gaps and adds steps, then switches sharing on;
  3. the proctor signs in and sees the mentee list;
  4. the proctor opens a mentee and marks a discussion;
  5. the staff dashboard counts.

  It includes the demo login emails and how to read sign-in links from the file outbox on the demo copy.
- **`deploy/README.md`** gets a "Run a demo copy" section: same Docker bundle, `ENV=development` settings, file email backend, then `seed --demo`. It warns never to point it at the production database.

### 6.8 Privacy

- `docs/privacy.md` gets a "Proctor sharing" section covering:
  - what is shared (target, gaps, roadmap and notes, last active);
  - that it is off by default and withdrawable at once;
  - that proctors see non-sharing mentees only by the name the department gave;
  - that USNs are staff/proctor-only;
  - that erasure removes everything.
- Export (`/me` data download) includes the target, roadmap and USN link.

## 7. Calls made by the designer (owner may override)

1. **Sharing is off by default** and recorded in the consent ledger. Proctors see non-sharing mentees as name plus "Not shared yet" so they know whom to nudge.
2. **Students enter their USN** to be matched to their proctor. Spoofing is handled by "Not my mentee", showing the account's display name to the proctor, and one account per USN.
3. **One target role per student**, changeable.
4. **Roadmap steps:** at most 30, three statuses, free-text notes ≤ 500 chars.
5. **"Mark as discussed"** is the only proctor write action. There is no editing, assigning or messaging.
6. **The top 3 gaps shown to proctors** exclude items already in the roadmap.
7. **The demo runs on a separate demo copy with `seed --demo`**, never on the production server.
8. **Proctor access is by email in the sheet,** with no new account role. Staff can see the proctor view too.

## 7a. Settled after the builder check (designer's calls, owner may override)

9. **Batch:** the proctor sheet gains an optional fifth column, `mentee_batch_year`. If it is blank, the batch shows as "—". The batch is never guessed from the USN.
10. **USN source:**
    - If the student's person has a `person_contact` USN (imported and claimed in Phase 4, so already verified), that USN is used and the student is not asked.
    - Only self-service students type a USN into `student_usn`.
    - A typed USN must not equal any other person's `person_contact` or `student_usn` USN in the branch. If it does, the student sees "This USN is already linked; ask your department."
    - "Not my mentee" writes a `proctor_block(proctor_id, person_id)` row. Re-importing the sheet does not clear blocks. Staff can clear a block from the Proctors section.
11. **"Last active"** means the latest update to the student's target or roadmap. It is not login telemetry, so the proctor-sharing consent covers it, and the UI labels it "Last updated their path".
12. **Who counts as a student:**
    - a signed-in member whose person `batch_year >= current UTC year`, so final-year students are included;
    - evaluated at read time;
    - `aggregate_only` and `public_campus` visibility both qualify.
    - A claim-pending person (R6) can view Gap Radar but cannot set a target, edit the roadmap or share.
13. **Staff on `/proctor`:**
    - staff choose a proctor from a selector and then see exactly what that proctor sees, with shared data only and nothing more about non-sharing students;
    - staff cannot "Mark as discussed".
14. **Erasure:**
    - Erasing a student deletes their `student_target`, `roadmap_step`, `student_usn` and blocks, and deletes any `proctor_mentee` row with their USN.
    - The USN joins the Phase 4 `erased_usn` suppression list through `suppress_person` or the equivalent path, so the proctor import skips it and reports "Erased — skipped".
    - `proctor_mentee.usn` is stored in plaintext. It is staff- and proctor-only, like `person_contact`.
15. **Hidden or suppressed target role:**
    - `role_pathway` raises `LookupError` for a hidden role and returns `suppressed` for an under-K role with a public holder. Both lead to the same student notice: "Fewer than 5 seniors have reached this role yet — pick a broader role or check back later."
    - The proctor row then shows "Target has too few seniors yet" and no gaps.
    - The role picker offers only roles that currently have a usable (non-hidden, non-suppressed) pathway.
16. **Demo seed:**
    - `seed --demo` adds to the existing seed and is idempotent, using fixed demo emails.
    - It picks targets only from roles whose pathway is not suppressed in the seeded data, adding verified or base-trusted seniors where needed.
    - Staff on the demo copy come from `ADMIN_EMAILS` in the demo `.env`, as documented in the demo script.

## 8. Left to the builder

- Exact component layout within the Legacy Ledger profile.
- Wording beyond the fixed strings above.
- Index choices and the exact demo dataset values.
- How reordering works (up/down buttons are fine; drag is optional and must stay keyboard-accessible).
