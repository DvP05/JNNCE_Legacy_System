import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { eraseProfile, scrollWidth, signIn } from "./helpers";

// FRESH DATABASE ONLY. A seed person can be claimed once, so this spec passes once per database.
// Before every run: drop and recreate the `legacy` database, then
// `uv run python -m alembic upgrade head` and `uv run python -m app.seed` (in backend/).
test.setTimeout(240_000);

const STAFF = "e2e-staff-growth@example.com"; // in ADMIN_EMAILS (playwright.config.ts)

type StaffPerson = { person_id: number; batch_year: number; branch_code: string; origin: string };

/** The API's current_semester(): Aug-Dec count the odd semester, Jan-Jul the even one. */
function semesterOf(batchYear: number, now = new Date()): number {
  const left = batchYear - now.getFullYear();
  const sem = now.getMonth() >= 7 ? 7 - 2 * (left - 1) : 8 - 2 * left;
  return Math.max(1, Math.min(8, sem));
}

function batchWithSemester(sems: number[]): number {
  const year = new Date().getFullYear();
  for (let b = year; b <= year + 4; b++) if (sems.includes(semesterOf(b))) return b;
  throw new Error(`no current batch is in semester ${sems.join(" or ")}`);
}

async function member(browser: Browser, email: string, contexts: BrowserContext[]) {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await signIn(page, email);
  return { ctx, page };
}

async function student(browser: Browser, email: string, name: string, batch: number, contexts: BrowserContext[]) {
  const { page } = await member(browser, email, contexts);
  await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Batch year").fill(String(batch));
  await page.getByLabel("Branch").selectOption("CSE");
  await page.getByLabel("Store my profile so juniors can learn from my path (required)").check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Create my profile" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return page;
}

test("cards and letters: share, switch off, write, publish, read by semester", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one staff-driven run is enough");
  const stamp = Date.now();
  const contexts: BrowserContext[] = [];
  const letterText = `Growth ${stamp}: start the capstone early and ask a senior to read your first draft.`;
  try {
    // Setup: staff hands a seed alumnus who holds a job to a new account, public on the campus lists.
    const staff = await member(browser, STAFF, contexts);
    await staff.ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    await staff.page.goto("/staff", { waitUntil: "networkidle" });
    await expect(staff.page.getByRole("heading", { name: "Staff console" })).toBeVisible();
    const res = await staff.page.request.get("/api/staff/people?state=all");
    expect(res.ok()).toBeTruthy();
    const candidates = ((await res.json()) as StaffPerson[]).filter(
      (p) => p.origin === "seed" && p.branch_code === "CSE" && p.batch_year <= new Date().getFullYear() - 1,
    );
    expect(candidates.length).toBeGreaterThan(0);

    let alu: Page | null = null;
    for (const [i, cand] of candidates.slice(0, 20).entries()) {
      await staff.page.goto("/staff", { waitUntil: "networkidle" });
      await staff.page.getByLabel("Person ID").fill(String(cand.person_id));
      await staff.page.getByRole("button", { name: "Create claim link" }).click();
      const claimInput = staff.page.getByRole("textbox", { name: "Claim link", exact: true });
      await expect(claimInput.or(staff.page.locator("p[role=alert]"))).toBeVisible();
      if (!(await claimInput.isVisible())) continue; // claimed by another spec
      const email = `e2e-alumnus-${i}-${stamp}@example.com`;
      const cur = await member(browser, email, contexts);
      await cur.ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
      await cur.page.goto(await claimInput.inputValue());
      await expect(cur.page.getByRole("heading", { name: "Claim your profile" })).toBeVisible();
      await cur.page.getByLabel("Visibility").selectOption("public_campus");
      await cur.page.getByLabel("Store my profile so juniors can learn from my path (required)").check();
      await cur.page
        .getByLabel("Show my name on seniors lists and Path Twins (you can turn this off any time)")
        .first()
        .check();
      await cur.page.getByLabel("I am 18 or older").check();
      await cur.page.getByRole("button", { name: "Claim this profile" }).click();
      await expect(cur.page).toHaveURL(/\/me$/);
      const roles = (await (await cur.page.request.get("/api/me/letters/roles")).json()) as unknown[];
      if (roles.length > 0) {
        alu = cur.page;
        break;
      }
    }
    expect(alu, "found a seed alumnus holding a job").not.toBeNull();
    const aluPage = alu!;

    // (1) The alumnus sees "Your Legacy Card"; Copy link puts the card URL on the clipboard.
    const card = aluPage.locator("section#card");
    await expect(card).toContainText("Your Legacy Card");
    await expect(card.getByRole("switch", { name: "Show my card" })).toBeChecked();
    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(card.getByRole("status")).toHaveText("Link copied");
    const mine = (await (await aluPage.request.get("/api/me/card")).json()) as { url: string; card: { slug: string } };
    const slug = mine.card.slug;
    expect(await aluPage.evaluate(() => navigator.clipboard.readText())).toBe(mine.url);
    expect(mine.url).toMatch(new RegExp(`/card/${slug}$`));

    // (2) Signed out, /card/{slug} shows the card.
    const anon = await (await browser.newContext()).newPage();
    contexts.push(anon.context());
    const shown = await anon.goto(`/card/${slug}`);
    expect(shown?.status()).toBe(200);
    await expect(anon.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(anon.getByText("JNNCE Legacy").first()).toBeVisible();

    // (6) axe: no serious or critical violations on the card page.
    const { violations } = await new AxeBuilder({ page: anon }).analyze();
    const bad = violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `[${v.impact}] ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    expect(bad, bad.join("\n")).toEqual([]);

    // (7) At 375px the card page does not scroll sideways.
    await anon.setViewportSize({ width: 375, height: 812 });
    await anon.goto(`/card/${slug}`);
    await expect(anon.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await scrollWidth(anon)).toBeLessThanOrEqual(375);

    // (3) Turning the card off sends the old link to 404.
    await card.getByRole("switch", { name: "Show my card" }).uncheck();
    await expect(card.getByRole("switch", { name: "Show my card" })).not.toBeChecked();
    await expect(card.getByRole("button", { name: "Copy link" })).toHaveCount(0);
    const gone = await anon.goto(`/card/${slug}`);
    expect(gone?.status()).toBe(404);

    // (4) The alumnus writes a letter for the semester the first student is in; staff publish it.
    const readerBatch = batchWithSemester([5, 6]);
    const readerSem = semesterOf(readerBatch);
    const youngerBatch = batchWithSemester([3, 4]);
    const letters = aluPage.locator("section[aria-labelledby=letters-h]");
    await expect(letters).toBeVisible();
    const roleKey = ((await (await aluPage.request.get("/api/me/letters/roles")).json()) as { role_key: string }[])[0].role_key;
    await letters.getByLabel("Opens in semester").selectOption(String(readerSem));
    await letters.getByLabel("Your letter").fill(letterText);
    await letters.getByRole("button", { name: "Send letter for review" }).click();
    await expect(letters.getByText("Sent for review")).toBeVisible();

    await staff.page.goto("/staff", { waitUntil: "networkidle" });
    const row = staff.page.getByRole("listitem").filter({ hasText: `Growth ${stamp}` });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Publish" }).click();
    await expect(row).toHaveCount(0);

    // (5) A student in that semester reads it on the role page; a younger student sees only the teaser.
    const older = await student(browser, `e2e-reader-a-${stamp}@example.com`, "Growth Reader Five", readerBatch, contexts);
    await older.goto(`/roles/${roleKey}`);
    await expect(older.getByRole("heading", { name: "Letters from seniors" })).toBeVisible();
    await expect(older.getByText(letterText)).toBeVisible();

    const younger = await student(browser, `e2e-reader-b-${stamp}@example.com`, "Growth Reader Three", youngerBatch, contexts);
    await younger.goto(`/roles/${roleKey}`);
    await expect(younger.getByRole("heading", { name: "Letters from seniors" })).toBeVisible();
    await expect(younger.getByText("More letters from seniors open in later semesters.")).toBeVisible();
    await expect(younger.getByText(letterText)).toHaveCount(0);

    // Clean up so the run adds nobody to the seed's data.
    await eraseProfile(older, `e2e-reader-a-${stamp}@example.com`);
    await eraseProfile(younger, `e2e-reader-b-${stamp}@example.com`);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
