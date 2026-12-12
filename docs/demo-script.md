# Demo script: the proctor loop (10 minutes)

For presenting JNNCE Legacy to faculty and staff. Everything here uses made-up people on a **demo copy**. Never run it on the production site.

## Before you start (once, 10 minutes ahead)

1. Set up the demo copy and load the demo data: see "Run a demo copy" in [deploy/README.md](../deploy/README.md). The last command should print `Proctor demo ready: ...` (4 proctors, 32 students, 32 mentees).
2. Open two browser windows, one normal and one private/incognito, so you can be two people at once. Keep the file-outbox command from step 5 of "Run a demo copy" ready in a terminal.
3. Be signed out in both.

### Demo logins

| Role | Email | Who they are |
| --- | --- | --- |
| Staff | `demo-staff@example.com` | Whatever you put in `ADMIN_EMAILS` on the demo copy |
| Proctor | `proctor1@example.com` | Dr. A. Rao, 8 mentees (students 01 to 08) |
| Proctor | `proctor2@example.com` to `proctor4@example.com` | Dr. B. Shetty, Prof. C. Nayak, Prof. D. Kulkarni |
| Student who is not sharing | `student06@example.com` | Suresh Iyer, graduating next year, one of Dr. Rao's mentees |
| Student who is sharing | `student01@example.com` | Divya Bhat, graduating this year, one of Dr. Rao's mentees |

Students `student01` to `student32` have targets and roadmaps; students 06, 12, 19, 25, 29 and 32 are not sharing. Names and batches are fake.

### How to sign in (every time)

There is no password and no real email on a demo copy.

1. Go to **Sign in**, type the email, press **Email me a sign-in link**. The page says the link was sent.
2. In the terminal, print the newest outbox file with the one-liner from step 5 of "Run a demo copy" in [deploy/README.md](../deploy/README.md).
3. Copy the address that ends in `/auth/verify#token=...` from the `body` text, paste it into the browser.
4. Press **Continue as ...**. The staff and proctor demo accounts have no profile, so they land on a "Create your profile" form: ignore it and use the **Staff** or **Proctor** link in the header. The student accounts land on their profile.

Do this for each person *before* the talk if you can: sign in as staff in the normal window and as the proctor in the private window, so nobody watches you copy links. The student is signed in during step 2.

---

## 1. The problem (1 minute)

Say: "Every faculty member has mentees, but nobody knows what the students are aiming for or how far they have got. Students look at what seniors did and then never tell anyone their plan. This lets a student share a plan with their proctor, if they choose to, and lets the proctor start the conversation from it."

Show nothing yet. Open the home page if you want a backdrop.

## 2. Staff loads the proctor sheet (2 minutes)

Window 1, signed in as `demo-staff@example.com`. Open **Staff** in the header.

1. Scroll to **07 — Proctors**. Say: "The department keeps one sheet: each proctor's email and name, then each mentee's USN, name and batch. Staff upload it here. A proctor signs in with the email on the sheet; there is no other account to create."
2. Point at **Download template (.csv)** and **sample-proctors.csv**: "There is a blank template and a sample with fake names."
3. Under **Step 2 — Preview, then import**, choose a file with **Proctor sheet (.xlsx or .csv)** (use `sample-proctors.csv`) and press **Preview**. The counts appear: Proctors, Mentees, Matched students, Erased — skipped. Say: "Preview saves nothing. If any row has a problem, such as a bad email, a USN typed twice or a missing name, it is listed and **Import** stays off with 'Fix the errors before importing.'"
4. **Do not press Import on the demo copy.** The sheet replaces the whole department sheet, and the demo's own 4 proctors would be removed. The demo sheet is already loaded.
5. Under **See a proctor's list**, choose **Dr. A. Rao — 8 mentees** from the **Proctor** menu. Say: "Staff see exactly what that proctor sees, read-only."
6. Scroll up to **00 — Pilot** and read out three counts: **Students with a target**, **Students sharing**, **Discussions (30 days)**. Say: "Counts only, no names. This is how the department knows whether it is being used." Remember two numbers for the end: on a fresh demo copy **Students sharing** is 26 and **Discussions (30 days)** is 10.

## 3. A student sets a path and shares it (3 minutes)

Window 1, **Sign out**, then sign in as `student06@example.com` (Suresh Iyer). Open **My profile** and use the section menu to go to **My path**.

1. **Target role.** Say: "Suresh has picked a target role." Press **Change target**, type `engineer` in **Your target role** and choose a role from the list. Say: "Only roles that five or more seniors reached are offered, so no one can be singled out." Press **See the role page** if you want to show it is the same data.
2. **What seniors had.** Courses, Internships, Skills and Project domains appear. Read one line: "62% of seniors who became (the role) had (an item)." Say: "This is a share of seniors, never a score for the student." Items Suresh already has say **You have this**.
3. Press **Add to my roadmap** next to one course. The button changes to **In your roadmap**.
4. **Your roadmap.** The step appears. Mark one step **Done** (the **Planned / Doing / Done** control). Optionally type a note ("Talking to a senior about this") and click away; it saves.
5. **Share with your proctor.** Say: "This is off until the student turns it on, and the student can turn it off at any time." Turn on **Share with my proctor**. Suresh's USN is already on the department sheet, so he is not asked for it (a student who is not on the sheet would be asked for **Your USN** here). The line **Your proctor: Dr. A. Rao** appears.

## 4. The proctor sees their mentees (2 minutes)

Window 2 (private window), sign in as `proctor1@example.com` (Dr. A. Rao). Click **Proctor** in the header.

1. The page is **Your mentees**. Say: "Dr. Rao sees eight students. Those who share show their target role, the top three gaps, how many roadmap steps are done, when they last updated their path and when it was last discussed. Those who do not share show only the name and batch from the sheet and **Not shared yet**."
2. Find **Suresh Iyer**: he now shows his target and **Steps N/M** (his steps done out of his total) with **Last updated their path** today. Say: "That is when he changed his plan, not when he logged in. We do not track logins."
3. Use the filters: **Not shared** (the proctor knows whom to nudge), then **Not discussed in 30 days**, then **All**.

## 5. The proctor opens a mentee and logs a discussion (1 minute)

Still window 2.

1. Click **Suresh Iyer**. Show the target role, the **What seniors had** list (read only, with **Has this** and **In their roadmap** marks) and **Their roadmap** with statuses and notes.
2. Press **Mark as discussed**. The line changes to **Discussed today**. Say: "This is the only thing a proctor can write. No messaging, no editing the student's plan."
3. Mention **Not my mentee**: "If a student typed someone else's USN, the proctor removes them with this, and a re-import will not bring them back."

## 6. The student stays in control (45 seconds)

Window 1 (still Suresh). Turn **Share with my proctor** off. In window 2, reload Suresh's page: it says **This student has stopped sharing.** and the plan is gone; back on **Your mentees**, he is **Not shared yet**. Say: "Withdrawing hides it at once."

## 7. Back to the department (30 seconds)

Window 1, sign out, sign in as `demo-staff@example.com`, open **Staff**, **00 — Pilot**. **Discussions (30 days)** has gone up by one (11), and **Students sharing** is back to 26 because Suresh turned sharing on and then off again. Say: "The department can see whether the loop is turning, without seeing anyone's plan."

Close with privacy ([docs/privacy.md](privacy.md), "Proctor sharing"): "Off by default, withdrawn at once, USNs stay with the department, and erasing a student removes everything."

---

## If something goes wrong

- **The sign-in link was not in the outbox.** Wait a few seconds and run the command again. An address can ask for one link a minute; if sign-in is refused with a "too many" message, the hourly limits are still at their defaults: set `LOGIN_PER_EMAIL_PER_HOUR` and `LOGIN_PER_IP_PER_HOUR` to 1000 in the demo `.env` and apply it with `docker compose -f compose.yml -f compose.demo.yml up -d` (a plain `restart` does not reload `.env`; see "Run a demo copy").
- **`student06` already shares.** Someone ran the script before. Pick `student12`, `student19`, `student25`, `student29` or `student32` instead (their proctors are `proctor2` to `proctor4`), or reset the demo copy ("Run a demo copy" in [deploy/README.md](../deploy/README.md)).
- **The role you want is missing from the list.** Only roles reached by five or more seniors are offered; pick another.
- **After the talk:** this copy has fake data only, but still do not connect it to anything real. Remove it with `docker compose -f compose.yml -f compose.demo.yml down -v` as described in the deploy README.

---

## Optional add-on: cards and letters (4 minutes)

Run it after section 7, or on its own. It uses the two demo alumni and three demo letters that `python -m app.seed --demo` adds.

| Role | Email | Who they are |
| --- | --- | --- |
| Alumnus | `alumni1@example.com` | Meera Hegde, Software Engineer at Zoho, public, two letters (Sem 3 and Sem 5) |
| Alumnus | `alumni2@example.com` | Rohan Bhat, Data Analyst at Swiggy, public, one letter (Sem 7) |

Sign in the way described at the top. Both demo alumni already have a profile.

1. **The card, signed out (1 minute).** Open `/card/demoalumni01` in the private window without signing in. Say: "This is what an alumnus can hand to a junior: name, class, first job, nothing else. No email, no USN, no timeline." Open `/card/demoalumni01/opengraph-image` to show the share image that WhatsApp displays.
2. **Turning it off (1 minute).** Sign in as `alumni2@example.com`, open `/me`, section "Your Legacy Card". Show the preview and press **Copy link**. Switch **Show my card** off, reload `/card/demoalumni02` in the other window: "not found". Say: "The alumnus decides. Switching it back on gives a new link, so the old one never returns." After the demo, switch it back on if you want the card for next time (the new link replaces `/card/demoalumni02`).
3. **Letters (2 minutes).** As `alumni1@example.com`, open "Leave a letter for juniors": write a short letter for Sem 5 and press **Send for review**. Sign in as `demo-staff@example.com`, open **Staff**, "08 — Letters" and press **Publish**. Then sign in as any demo student (for example `student01@example.com`) and open the Software Engineer role page: "Letters from seniors" shows the letters that have opened for their semester, and a line that more open later. Say: "Staff review everything first, and a letter stays locked until the student reaches the semester."

Reset by re-running `python -m app.seed --demo` (it restores the two cards and three letters); letters you added stay until you delete them.
