# Pilot runbook for department staff

This is for the people in the CSE (Data Science) department who load graduates into JNNCE Legacy, invite them and approve their claims. You need a staff account (your email is listed by the IT team in `ADMIN_EMAILS`; see [deploy/README.md](../deploy/README.md)). Sign in at the site, then open **Staff** in the header.

The staff page has numbered sections: 00 Pilot, 04 Import, 05 Invites, 06 Claims awaiting approval.

## 1. Prepare the spreadsheet

On the staff page, section **04 — Import**, download the template (`.xlsx`). Or use the CSV templates (`people.csv` and `events.csv`). "Sample with fake names" shows what a filled-in file looks like. Never put real data into the samples.

You fill two sheets: **People** (one row per graduate) and **Events** (one row per course, internship, project, certification or honour). The two are tied together by the USN.

**People columns**

| Column | Needed? | What to write |
| --- | --- | --- |
| `usn` | Yes | VTU USN, for example `4JN22CD001`. Spaces and lower case are fixed for you. |
| `name` | Yes | The name as the graduate would write it. |
| `email` | No | Personal email, if you have one. Without it the person can only be invited by a WhatsApp link. |
| `batch_year` | Yes | Graduation year, for example `2023`. |
| `outcome` | No | `job`, `higher_studies` or `other`. |
| `company`, `role` | For `job` | Both are needed when the outcome is a job. |
| `program` | For `higher_studies` | For example `MS Computer Science`. |
| `channel` | No | `on_campus`, `off_campus`, `ppo` or `referral`. |
| `segment` | No | `service`, `product`, `gcc`, `startup`, `core`, `govt_psu` or `academia`. |
| `outcome_semester` | No | 1 to 8. |

**Events columns**

| Column | Needed? | What to write |
| --- | --- | --- |
| `usn` | Yes | Must match a person in the People sheet (or one already imported). |
| `kind` | Yes | `internship`, `project`, `course`, `certification` or `honor`. |
| `name` | Yes | The course, project, certification or honour name. |
| `company` | For internships | The company. |
| `domain` | For projects | The area, for example `Web development`. |
| `skills` | No | Separated by semicolons: `Python; SQL`. |
| `semester` | No | 1 to 8. |

**Common mistakes**

- A USN that is not a VTU USN (a missing letter, a phone number).
- The same USN twice in the People sheet.
- An Events row whose USN is blank, or whose person is not in the file.
- `kind`, `outcome`, `channel` or `segment` spelled differently from the lists above.
- A `job` outcome without company and role.
- The same company or course written two ways ("Infosys" and "Infosys Ltd"). Each spelling becomes a separate name that shows up in search and on role pages.
- Blank rows are ignored, so they are harmless.

## 2. Import: preview, fix, import

1. Choose the file: one `.xlsx`, or `people.csv` together with `events.csv` (select both at once).
2. Press **Preview**. Nothing is saved yet.
3. Read the counts: New, Updated, Unchanged, "Claimed — skipped", "Erased — skipped" and "Held back (fix errors)".
4. If **Problems to fix** appears, each line gives the sheet, row, column and what is wrong. Fix the spreadsheet and preview again. Rows with a problem are held back; the rest can still be imported, but it is cleaner to fix everything first.
5. Check **New names this import will add**. Spelling mistakes here become permanent names in search.
6. Press **Import N rows**. You can repeat an import safely: unchanged rows stay as they are.

Things to know:

- Imported people are counted in anonymous totals only. Their name is never shown until they claim the record and choose to be public.
- Re-importing never overwrites a record that has been claimed ("Claimed — skipped").
- A people-only upload (no events rows) replaces only each person's outcome (job, higher studies, other) and leaves their internships, projects and other events alone.
- A person who has been erased is skipped on re-import ("Erased — skipped").
- USN and email are visible to staff only.

## 3. Check that role pages show data

After the first import, open **Roles** from the public site. Pick a role such as Software Engineer. A role page shows data only once at least 5 counted people hold it; with fewer, it shows that there is not enough data yet. That is deliberate privacy protection, not a fault. If a company or role you expect is missing, look for a spelling difference in the spreadsheet.

## 4. Send invites

Section **05 — Invites** lists imported people with their state (not invited, queued, invited, failed, awaiting approval, claimed).

**People with an email**

1. Filter by batch and state if you want.
2. Tick people, or **Select all eligible** (never invited, or the last try failed).
3. Press **Send email invites (N)**. Send about 50 at a time, so replies and questions arrive in a manageable stream.
4. The emails go out over the next few minutes. They are plain text, with a link that works once and lasts 14 days. Sending is limited to 20 emails a minute and 300 a day (the day resets at 05:30 IST); anything over waits for the next window.
5. If an invite shows **failed**, the reason is shown under it. Fix the email address in the spreadsheet, re-import, and use **Retry**.

**People without email (WhatsApp)**

- Press **Copy link** on a row and paste it into a message to that person. Or use **Download links (CSV)** to get a link for everyone listed.
- Send each link to that person only. Shared links ask for the USN too, and every shared-link claim waits for your approval.
- A shared link stops working after 5 wrong USNs for that person. Press **Copy link** again to send a fresh one; this makes the old link stop working, so only the newest one can be used.
- Anyone who holds a shared link can use up those 5 tries with wrong USNs, which stops that person's shared links. If someone says their link "does not work", send a fresh link. Links that were emailed (section 4, step 3) are not affected.

## 5. Approve claims

Section **06 — Claims awaiting approval** lists claims that need a decision.

- Each claim shows who claimed it, how they were invited, and badges: "Email matches" and "USN matched".
- If it looks right, press **Approve**. If you do not recognise the person, press **Reject** and confirm.
- Until you approve, the person sees "Almost there". They can look at their record but cannot edit it, and they cannot make it public. After approval they can edit, and can choose to show their name on seniors lists.

## 6. Watch the dashboard

Section **00 — Pilot** shows counts only: Imported, Invited, Claimed, Awaiting approval, Public, sign-ups, Active this week, and path and twins views in the last 7 days. It never shows names. If "Awaiting approval" keeps growing, approve claims more often. If "Invited" is high but "Claimed" low, remind people on WhatsApp.

## 7. Erase request

Keep a log of every erase request **outside this system** (a notebook or spreadsheet: date, person's name, who handled it). If the database is ever restored from a backup, this log is how erasures made since that backup are repeated (see [deploy/RESTORE.md](../deploy/RESTORE.md)). Erased data can remain in backups for up to 14 days.

A graduate who wants their record removed should ask the department (for example by email to the pilot coordinator).

- **They never claimed it**: erase it yourself. Open section **05 — Invites**, find the person (use the batch filter), press **Erase**, type their name exactly as shown, and press **Erase for good**. Their name, USN, email, timeline, invites and links are deleted and the row disappears. The USN is remembered only as a one-way keyed hash (not the USN itself), so a later re-import skips them ("Erased — skipped") and they do not come back.
- **They have an account** (they claimed it, or a claim is waiting): staff cannot erase them, and the page says "This person has an account; they can erase it from their profile." They can delete everything themselves on their profile page, **Delete my profile and data**. If their claim is **awaiting approval**, reject it first in section **06 — Claims awaiting approval**, then erase the record in section 05 (the page reminds you with "Reject the claim first, in section 06, then erase.").

## 8. A student's USN is "already linked"

If a student says their USN is "already linked", someone else typed it and is sharing with that proctor (a typed USN is dropped as soon as its owner stops sharing): ask the proctor named on the sheet for that USN to press **Not my mentee** on the wrong account, which frees the USN so the student can enter it.

## 9. If emails are not arriving

1. In section 05, look at the state. **queued** means it is waiting its turn (rate limits above). **failed** shows the error.
2. Ask the person to check Spam and Promotions; mail from a new sender often lands there.
3. If all invites fail, or sign-in links also do not arrive, tell the IT team: the mail settings (SMTP host, login, sender address) or SPF/DKIM for the sender domain need checking. They can start with "Emails not arriving" in [deploy/README.md](../deploy/README.md).
4. In the meantime, use WhatsApp links (section 4).

Backups and restoring the server are the IT team's job: see [deploy/RESTORE.md](../deploy/RESTORE.md).
