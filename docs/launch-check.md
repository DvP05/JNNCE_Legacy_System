# Launch check (Phase 6)

Lighthouse 13.8 on a production build, mobile mode with simulated throttling (Slow 4G, 4x CPU), Chrome 159 headless, run on a developer laptop on 2026-12-12.

## How it was run

1. Reset the local `legacy` database, `alembic upgrade head`, `python -m app.seed`, then `python -m app.seed --demo` (the demo accounts and the demo alumni cards below need it).
2. API: `uvicorn app.main:app` with `EMAIL_BACKEND=file`, `ADMIN_EMAILS=demo-staff@example.com`, and the login, search and card rate limits raised to 1000 so the check does not trip them.
3. Web: `npm run build && npm start` in `frontend/` (nothing else running, `.next` deleted first).
4. `npm run launch-check -- --label <name> --runs 3` (script: `frontend/scripts/launch-check.mjs`, `lighthouse` is a dev dependency because `npx` would download it on every run). Set `EMAIL_OUTBOX_DIR` to the API's outbox folder. The script signs in `student01@example.com` and `proctor1@example.com` by asking the API for a sign-in link and reading it from the file outbox, then sends that session cookie with Lighthouse for `/me` and `/proctor`. Each page is run 3 times and the median of each number is reported. Raw reports and `summary.json` go to `frontend/test-results/lighthouse/<label>/` (git-ignored).

## Targets

LCP at most 3.0 s, TBT at most 300 ms, CLS at most 0.1, Accessibility at least 95. "No route heavier" and the 150 kB first-load cap win over these targets.

## Results

| Page | Run | Perf | A11y | LCP (ms) | TBT (ms) | CLS | Transferred (KB) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | before | 99 | 100 | 870 | 121 | 0 | 307 |
| `/` | after | 100 | 100 | 888 | 27 | 0 | 307 |
| `/roles` | before | 99 | 100 | 711 | 113 | 0 | 310 |
| `/roles` | after | 100 | 100 | 683 | 30 | 0 | 310 |
| `/roles/software-engineer` | before | 98 | 100 | 849 | 151 | 0 | 315 |
| `/roles/software-engineer` | after | 98 | 100 | 870 | 167 | 0 | 315 |
| `/me` (signed in) | before | 100 | 100 | 848 | 88 | 0 | 320 |
| `/me` (signed in) | after | 99 | 100 | 870 | 110 | 0 | 320 |
| `/proctor` (signed in) | before | 100 | 100 | 687 | 30 | 0 | 303 |
| `/proctor` (signed in) | after | 100 | 100 | 698 | 25 | 0 | 303 |
| `/card/demoalumni01` | before | 99 | 100 | 666 | 104 | 0 | 296 |
| `/card/demoalumni01` | after | 100 | 100 | 669 | 34 | 0 | 296 |

**Every page meets every target on the first run, so no performance fix was made.** "Before" is that first run. "After" is a second, independent run of the same build, taken at the end of the phase to check the result holds; the differences between the two (for example TBT 121 ms against 27 ms on `/`) are run-to-run noise on a laptop, not an effect of any change. No code, font, image or bundle change was made for the launch check, and the 150 kB first-load cap still holds on every route (build route table: `/me` 148 kB, `/staff` 148 kB, `/roles` 145 kB, `/roles/[roleKey]` 146 kB, `/card/[slug]` 138 kB; `/me` and `/staff` are the largest).

## Targets still missed

None on these six pages. Not measured: the other signed-in pages (`/staff`, `/proctor/[menteeId]`, `/twins`, `/explore`), and any real network or device. The slowest numbers are the role page's TBT (about 150 to 170 ms, well under 300 ms) because it renders the River chart and the letters; if a later phase adds more to that page, check it first.

## Owner's real-phone check

Lighthouse simulates a slow phone; it is not one. Before the pilot, on a real low-end Android phone and on the college Wi-Fi (not on your fast home connection):

1. Open the live site in Chrome. Load `/`, then `/roles`, then a role page. Each should show its heading in about 3 seconds or less on a weak signal, and not jump around while loading.
2. Sign in with a real email. Check the link arrives and opens on the phone, and that you land on `/me`.
3. On `/me`, scroll the whole page. Nothing should run off the right edge, and every button should be easy to hit with a thumb.
4. As an alumnus, open "Your Legacy Card" and press **Copy link**, then **Share on WhatsApp**. WhatsApp should open with the card link, and the link preview should show the card image. Paste the link in a private (incognito) tab on the phone: the card should open without signing in.
5. Switch the card off and open the old link again: it should say "not found".
6. Open the site once on mobile data, then turn on airplane mode and reload: the offline page should appear, not a browser error.
7. Turn on the phone's dark mode and check that the page follows it and stays readable.
8. Write down any page that feels slow or any button that is hard to press, with the phone model, and send it to the developers.

## Re-running

Repeat "How it was run" after any change that adds client JavaScript, fonts or images. A number far outside the ranges above (LCP over 3 s, TBT over 300 ms) on the same laptop is worth investigating; differences of a few tens of milliseconds are noise.
