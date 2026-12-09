import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { latestClaimLink, signIn } from "./helpers";

// Needs a freshly seeded database: the sample people can be claimed only once.
// Reset before re-running (see docs/pilot-runbook.md for the dev commands); the import step
// itself tolerates an "unchanged" preview.
test.setTimeout(240_000);

const TEMPLATES = path.resolve(__dirname, "../../backend/app/pilot/templates");
const SAMPLE = [path.join(TEMPLATES, "sample-people.csv"), path.join(TEMPLATES, "sample-events.csv")];

const EMAIL_PERSON = { name: "Asha Rao", email: "asha.rao@example.com" };
const SHARED_PERSON = { name: "Ravi Kumar", usn: "4JN19CS002" };

async function newMember(browser: Browser, email: string, contexts: BrowserContext[]) {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await signIn(page, email);
  return page;
}

async function claimedCount(page: Page): Promise<number> {
  const stat = page
    .locator("section[aria-labelledby=pilot-h]")
    .getByText("Claimed", { exact: true })
    .locator("xpath=preceding-sibling::p");
  return Number((await stat.innerText()).replace(/,/g, ""));
}

test("pilot: import, invite, claim, approve, go public", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one staff-driven run is enough");
  const stamp = Date.now();
  const contexts: BrowserContext[] = [];
  try {
    // (1) Staff signs in, previews and imports the two sample files.
    const staffCtx = await browser.newContext();
    contexts.push(staffCtx);
    await staffCtx.grantPermissions(["clipboard-read", "clipboard-write"]);
    const staff = await staffCtx.newPage();
    await signIn(staff, "e2e-staff-pilot@example.com");
    await staff.goto("/staff");
    await expect(staff.getByRole("heading", { name: "Staff console" })).toBeVisible();

    await staff.getByLabel("Spreadsheet (.xlsx or .csv)").setInputFiles(SAMPLE);
    await staff.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(staff.getByText("Held back (fix errors)")).toBeVisible();
    await expect(staff.getByRole("heading", { name: /^Problems to fix/ })).toHaveCount(0);
    const commit = staff.getByRole("button", { name: /^Import \d+ rows?$/ });
    if (await commit.isEnabled()) {
      await commit.click();
      await expect(staff.getByRole("status").filter({ hasText: /^Imported / })).toBeVisible();
    } // else the sample is already in the database ("unchanged")

    // (2) Invites: a shared link copied for one person, an email invite sent to another.
    const invites = staff.locator("section[aria-labelledby=invites-h]");
    await expect(invites.getByRole("table", { name: "Invites" })).toBeVisible();

    await invites.getByRole("button", { name: `Copy link for ${SHARED_PERSON.name}` }).click();
    let sharedUrl = "";
    const manual = invites.getByLabel(`Shared link for ${SHARED_PERSON.name}`);
    await expect(invites.getByRole("status").filter({ hasText: "Copied" }).or(manual)).toBeVisible();
    if (await manual.isVisible()) sharedUrl = await manual.inputValue();
    else sharedUrl = await staff.evaluate(() => navigator.clipboard.readText());
    expect(sharedUrl).toMatch(/\/claim#token=[\w-]+$/);

    await invites.getByLabel(`Select ${EMAIL_PERSON.name}`).check();
    await invites.getByRole("button", { name: "Send email invites (1)" }).click();
    await expect(invites.getByRole("status").filter({ hasText: "1 queued" })).toBeVisible();

    // (3) The worker drains the queue into the file outbox.
    const inviteUrl = await latestClaimLink(EMAIL_PERSON.email);

    // (4) The person with the matching email claims at once.
    const a = await newMember(browser, EMAIL_PERSON.email, contexts);
    await a.goto(inviteUrl);
    await expect(a.getByRole("heading", { name: "Claim your profile" })).toBeVisible();
    await expect(a.getByLabel("Your USN")).toHaveCount(0);
    await a.getByLabel("Store my profile so juniors can learn from my path (required)").check();
    await a.getByLabel("I am 18 or older").check();
    await a.getByRole("button", { name: "Claim this profile" }).click();
    await expect(a).toHaveURL(/\/me$/);
    await expect(a.getByRole("heading", { name: EMAIL_PERSON.name })).toBeVisible();
    await expect(a.getByRole("heading", { name: "Almost there" })).toHaveCount(0);

    // (5) A second member opens the shared link: wrong USN is refused, the right one waits.
    const b = await newMember(browser, `e2e-pilot-b-${stamp}@example.com`, contexts);
    await b.goto(sharedUrl);
    await expect(b.getByRole("heading", { name: "Claim your profile" })).toBeVisible();
    await b.getByLabel("Your USN").fill("4JN19CS999");
    await b.getByLabel("Store my profile so juniors can learn from my path (required)").check();
    await b.getByLabel("I am 18 or older").check();
    await b.getByRole("button", { name: "Claim this profile" }).click();
    await expect(b.getByText("That USN doesn't match this record.")).toBeVisible();
    await b.getByLabel("Your USN").fill(SHARED_PERSON.usn);
    await b.getByRole("button", { name: "Claim this profile" }).click();
    await expect(b.getByRole("heading", { name: "Almost there" })).toBeVisible();

    // (6) Staff approves it.
    await staff.goto("/staff");
    await staff.getByRole("button", { name: `Approve ${SHARED_PERSON.name}` }).click();
    await expect(staff.getByText("No claims waiting for approval.")).toBeVisible();

    // (7) Now the member can choose public.
    await b.goto("/me");
    await expect(b.getByRole("heading", { name: "Almost there" })).toHaveCount(0);
    const pub = b.getByRole("switch", { name: /Show my name on seniors lists/ });
    await expect(pub).toBeEnabled();
    await pub.check();
    await expect(pub).toBeChecked();
    await b.reload();
    await expect(b.getByRole("switch", { name: /Show my name on seniors lists/ })).toBeChecked();

    // (8) The dashboard counts both claims.
    await staff.goto("/staff");
    expect(await claimedCount(staff)).toBeGreaterThanOrEqual(2);

    // The staff page, with import preview, invites and approvals on it, has no serious a11y issues.
    const { violations } = await new AxeBuilder({ page: staff }).analyze();
    const bad = violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `[${v.impact}] ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    expect(bad, bad.join("\n")).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
