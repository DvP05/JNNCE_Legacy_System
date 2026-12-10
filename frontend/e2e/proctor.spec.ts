import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { eraseProfile, scrollWidth, signIn } from "./helpers";

// FRESH DATABASE ONLY. The proctor sheet's USN 4JN26CS001 is erased at the end of the run
// (that is part of the test), and an erased USN is skipped by every later import. So this spec
// passes once per database. Before every run: drop and recreate the `legacy` database, then
// `uv run python -m alembic upgrade head` and `uv run python -m app.seed` (in backend/).
// The sheet import replaces the whole proctor sheet, so do not run it against a demo copy.
test.setTimeout(240_000);

const SAMPLE = path.resolve(__dirname, "../../backend/app/proctor/templates/sample-proctors.csv");

const STAFF = "e2e-staff-proctor@example.com"; // in ADMIN_EMAILS (playwright.config.ts)
const PROCTOR = { email: "e2e-proctor@example.com", name: "Dr Meera Rao" };
const MENTEE = { sheetName: "Asha Kumar", usn: "4JN26CS001" };

async function expectNoSeriousViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${label}: [${v.impact}] ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(bad, bad.join("\n")).toEqual([]);
}

/** Pick the sheet and wait for Preview to enable; retries until the page has hydrated and the input is wired up. */
async function chooseSheet(proctors: Locator, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await expect(async () => {
    await proctors.getByLabel("Proctor sheet (.xlsx or .csv)").setInputFiles(file);
    await expect(proctors.getByRole("button", { name: "Preview", exact: true })).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

async function member(browser: Browser, email: string, contexts: BrowserContext[]) {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await signIn(page, email);
  return page;
}

test("proctor loop: sheet, target, roadmap, share, discuss, stop sharing", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one staff-driven run is enough");
  const stamp = Date.now();
  const studentEmail = `e2e-mentee-${stamp}@example.com`;
  const studentName = "Spec Mentee";
  const contexts: BrowserContext[] = [];
  try {
    // (1) Staff uploads the sample proctor sheet and commits it.
    const staff = await member(browser, STAFF, contexts);
    await staff.goto("/staff");
    await expect(staff.getByRole("heading", { name: "Staff console" })).toBeVisible();
    const proctors = staff.locator("section[aria-labelledby=proctors-h]");
    await chooseSheet(proctors, SAMPLE);
    await proctors.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(proctors.getByRole("list", { name: "Preview counts" })).toBeVisible();
    await expect(proctors.getByRole("heading", { name: /^Problems to fix/ })).toHaveCount(0);
    const commit = proctors.getByRole("button", { name: /^Import \d+ rows?$/ });
    await expect(commit, "the proctor sheet is already imported: use a freshly reset database").toBeEnabled();
    await commit.click();
    await expect(proctors.getByRole("status").filter({ hasText: /^Imported / })).toBeVisible();
    await expect(proctors.getByRole("list", { name: "Import counts" })).toContainText("Mentees");

    // (2) A student (batch 2027) sets a target, adds gaps to the roadmap, marks one done, shares.
    const student = await member(browser, studentEmail, contexts);
    await expect(student.getByRole("heading", { name: "Create your profile" })).toBeVisible();
    await student.getByLabel("Display name").fill(studentName);
    await student.getByLabel("Batch year").fill("2027");
    await student.getByLabel("Branch").selectOption("CSE");
    await student.getByLabel("Store my profile so juniors can learn from my path (required)").check();
    await student.getByLabel("I am 18 or older").check();
    await student.getByRole("button", { name: "Create my profile" }).click();
    await expect(student.getByRole("heading", { name: studentName })).toBeVisible();

    const target = student.getByLabel("Your target role");
    await target.fill("software");
    await student.getByRole("option", { name: /Software Engineer/ }).first().click();
    await expect(student.getByRole("heading", { name: "What seniors had" })).toBeVisible();

    const adds = student.getByRole("button", { name: /^Add to my roadmap/ });
    const first = (await adds.nth(0).getAttribute("aria-label"))!.replace("Add to my roadmap: ", "");
    await adds.nth(0).click();
    await expect(student.getByRole("button", { name: `In your roadmap: ${first}` })).toBeVisible();
    const second = (await adds.nth(0).getAttribute("aria-label"))!.replace("Add to my roadmap: ", "");
    await adds.nth(0).click();
    await expect(student.getByRole("button", { name: `In your roadmap: ${second}` })).toBeVisible();
    expect(second).not.toBe(first);

    await student.getByRole("group", { name: `Status of ${first}` }).getByText("Done", { exact: true }).click();
    await expect(student.getByRole("group", { name: `Status of ${first}` }).getByLabel("Done")).toBeChecked();

    await student.getByRole("switch", { name: "Share with my proctor" }).check();
    await student.getByLabel("Your USN").fill(MENTEE.usn);
    await student.getByRole("button", { name: "Share", exact: true }).click();
    await expect(student.getByTestId("share-status")).toHaveText(`Your proctor: ${PROCTOR.name}`);

    // (5a) axe on /me "My path".
    await student.reload();
    await expect(student.getByRole("heading", { name: "What seniors had" })).toBeVisible();
    await expectNoSeriousViolations(student, "/me my path");

    // (3) The proctor sees the student as shared, opens the detail page and marks it discussed.
    const proctor = await member(browser, PROCTOR.email, contexts);
    await proctor.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Proctor" }).click();
    await expect(proctor.getByRole("heading", { name: "Your mentees", level: 1 })).toBeVisible();
    const row = proctor.getByRole("listitem").filter({ hasText: MENTEE.sheetName });
    await expect(row).toContainText("Steps 1/2");
    await expect(row).toContainText("Software Engineer");
    await expect(row).toContainText(`Signed in as ${studentName}`);
    // The other mentee on the sheet has not shared: name and batch only.
    const hidden = proctor.getByRole("listitem").filter({ hasText: "Bala Gowda" });
    await expect(hidden).toContainText("Not shared yet");
    await expect(hidden).not.toContainText("Steps");

    // (5b) axe on /proctor.
    await expectNoSeriousViolations(proctor, "/proctor");

    await row.getByRole("link", { name: MENTEE.sheetName }).click();
    await expect(proctor).toHaveURL(/\/proctor\/\d+\?shared=1$/);
    const detailUrl = proctor.url();
    await expect(proctor.getByRole("heading", { name: MENTEE.sheetName, level: 1 })).toBeVisible();
    await expect(proctor.getByText(first).first()).toBeVisible();
    await proctor.getByRole("button", { name: "Mark as discussed" }).click();
    await expect(proctor.getByText("Discussed today")).toBeVisible();

    // (4) The student turns sharing off; the proctor's detail page now says so.
    await student.getByRole("switch", { name: "Share with my proctor" }).click(); // async: state flips after the save
    await expect(student.getByRole("switch", { name: "Share with my proctor" })).not.toBeChecked();
    await proctor.goto(detailUrl);
    await expect(proctor.getByText("This student has stopped sharing.")).toBeVisible();
    await expect(proctor.getByText(first)).toHaveCount(0);
    await proctor.goto("/proctor");
    await expect(proctor.getByRole("listitem").filter({ hasText: MENTEE.sheetName })).toContainText("Not shared yet");

    // (6) At 375px /proctor does not scroll sideways.
    await proctor.setViewportSize({ width: 375, height: 812 });
    await proctor.goto("/proctor");
    await expect(proctor.getByRole("heading", { name: "Your mentees", level: 1 })).toBeVisible();
    expect(await scrollWidth(proctor)).toBeLessThanOrEqual(375);

    // (7) A staff account that is also a proctor has six header links; at 1280px they fit.
    const sheet =
      "proctor_email,proctor_name,mentee_usn,mentee_name,mentee_batch_year\n" +
      `${PROCTOR.email},${PROCTOR.name},4JN26CS001,Asha Kumar,2026\n` +
      `${PROCTOR.email},${PROCTOR.name},4JN26CS002,Bala Gowda,2026\n` +
      "e2e-proctor2@example.com,Prof Anil Iyer,4JN26CS003,Chitra Shetty,2026\n" +
      "e2e-proctor2@example.com,Prof Anil Iyer,4JN26CS004,Dev Patil,2026\n" +
      `${STAFF},Dr Staff Proctor,4JN26CS005,Esha Hegde,2026\n`;
    await staff.goto("/staff");
    await expect(staff.getByRole("heading", { name: "Staff console" })).toBeVisible();
    await chooseSheet(proctors, {
      name: "proctors-with-staff.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(sheet),
    });
    await proctors.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(proctors.getByRole("button", { name: /^Import \d+ rows?$/ })).toBeEnabled();
    await proctors.getByRole("button", { name: /^Import \d+ rows?$/ }).click();
    await expect(proctors.getByRole("status").filter({ hasText: /^Imported / })).toBeVisible();

    await staff.setViewportSize({ width: 1280, height: 800 });
    await staff.goto("/me");
    const nav = staff.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveCount(6);
    await expect(nav.getByRole("link", { name: "Proctor" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Staff" })).toBeVisible();
    expect(await scrollWidth(staff)).toBeLessThanOrEqual(1280);
    const right = await staff.evaluate(() => {
      const links = document.querySelectorAll('nav[aria-label="Main"] a');
      return Math.max(...Array.from(links, (a) => a.getBoundingClientRect().right));
    });
    expect(right).toBeLessThanOrEqual(1280);

    // Clean up: erase the student so the run adds nobody to the seed's data.
    await eraseProfile(student, studentEmail);
  } finally {
    for (const c of contexts) await c.close();
  }
});
