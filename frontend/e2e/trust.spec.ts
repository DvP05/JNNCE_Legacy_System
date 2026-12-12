import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { latestLink } from "./helpers";

test.setTimeout(150_000);

const scrollWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText(email);
  const link = await latestLink(email);
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: "Finish signing in" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Continue as / }).click();
  await expect(page).toHaveURL(/\/me$/);
}

async function newUser(
  browser: Browser,
  testInfo: TestInfo,
  email: string,
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(testInfo.project.use);
  const page = await ctx.newPage();
  await signIn(page, email);
  return { ctx, page };
}

type StaffPerson = {
  person_id: number;
  display_name: string;
  batch_year: number;
  branch_code: string;
  origin: string;
};

async function staffPeople(request: APIRequestContext): Promise<StaffPerson[]> {
  const res = await request.get("/api/staff/people?state=all");
  expect(res.ok()).toBeTruthy();
  return res.json();
}

test("vouch, claim and explainer flows", async ({ browser }, testInfo) => {
  const project = testInfo.project.name;
  const mobile = project === "mobile";
  const stamp = Date.now();
  const staffEmail = `e2e-staff-${project}@example.com`;
  const emailA = `e2e-${project}-a-${stamp}@example.com`;
  const contexts: BrowserContext[] = [];

  try {
    // (1) Staff signs in and finds a seed person to hand over.
    const staff = await newUser(browser, testInfo, staffEmail);
    contexts.push(staff.ctx);
    await staff.page.goto("/staff", { waitUntil: "networkidle" }); // the page must be hydrated before it is typed into
    await expect(
      staff.page.getByRole("heading", { name: "Staff console" }),
    ).toBeVisible();
    if (mobile) expect(await scrollWidth(staff.page)).toBeLessThanOrEqual(375);
    if (!mobile) {
      // The staff header (five links + search + theme + sign out) is the widest: it must fit wherever the desktop nav shows.
      for (const width of [768, 1024, 1280]) {
        await staff.page.setViewportSize({ width, height: 800 });
        const [inner, outer] = await staff.page.locator("header > div").evaluate((el) => [el.scrollWidth, el.clientWidth]);
        expect(inner, `staff header at ${width}px`).toBeLessThanOrEqual(outer);
      }
    }

    await staff.page.getByLabel("Show").selectOption("all");
    const everyone = await staffPeople(staff.page.request);
    const candidates = everyone
      .filter(
        (p) =>
          p.origin === "seed" &&
          p.branch_code === "CSE" &&
          p.batch_year <= 2025 &&
          // desktop and mobile run in parallel: give each its own half of the pool
          p.person_id % 2 === (mobile ? 1 : 0),
      )
      .reverse();
    expect(candidates.length).toBeGreaterThan(0);

    // (2) Staff issues a claim link; B claims it. Seed people who were claimed
    // by an earlier run, or who hold no job, are skipped.
    let b: { ctx: BrowserContext; page: Page } | null = null;
    let person: StaffPerson | null = null;
    let roleName = "";
    for (const [i, cand] of candidates.slice(0, 15).entries()) {
      await staff.page.goto("/staff", { waitUntil: "networkidle" }); // the page must be hydrated before it is typed into
      await staff.page.getByLabel("Person ID").fill(String(cand.person_id));
      await staff.page.getByRole("button", { name: "Create claim link" }).click();
      const claimInput = staff.page.getByRole("textbox", { name: "Claim link", exact: true });
      const refused = staff.page.locator("p[role=alert]");
      await expect(claimInput.or(refused)).toBeVisible();
      if (!(await claimInput.isVisible())) continue; // already claimed
      const claimUrl = await claimInput.inputValue();

      const cur = await newUser(
        browser,
        testInfo,
        `e2e-${project}-b${i}-${stamp}@example.com`,
      );
      contexts.push(cur.ctx);
      await cur.page.goto(claimUrl);
      await expect(
        cur.page.getByRole("heading", { name: "Claim your profile" }),
      ).toBeVisible();
      if (mobile) expect(await scrollWidth(cur.page)).toBeLessThanOrEqual(375);
      await cur.page.getByLabel("Visibility").selectOption("public_campus");
      await cur.page
        .getByLabel(
          "Store my profile so juniors can learn from my path (required)",
        )
        .check();
      await cur.page
        .getByLabel(
          "Show my name on seniors lists and Path Twins (you can turn this off any time)",
        )
        .first()
        .check();
      await cur.page.getByLabel("I am 18 or older").check();
      await cur.page.getByRole("button", { name: "Claim this profile" }).click();
      await expect(cur.page).toHaveURL(/\/me$/);

      const roles = await cur.page.request.get("/api/me/explainer-roles");
      const list = (await roles.json()) as { role_key: string; role_name: string }[];
      if (list.length > 0) {
        b = cur;
        person = cand;
        roleName = list[0].role_name;
        break;
      }
    }
    expect(b, "found a seed person holding a job").not.toBeNull();
    const bPage = b!.page;
    const bPerson = person!;
    await expect(
      bPage.getByText("Your profile counts toward branch statistics"),
    ).toBeVisible();

    // (3) A signs up, asks B to vouch; B confirms.
    const a = await newUser(browser, testInfo, emailA);
    contexts.push(a.ctx);
    await a.page.getByLabel("Display name").fill("E2E Junior");
    await a.page.getByLabel("Batch year").fill(String(bPerson.batch_year));
    await a.page.getByLabel("Branch").selectOption("CSE");
    await a.page
      .getByLabel("Store my profile so juniors can learn from my path (required)")
      .check();
    await a.page.getByLabel("I am 18 or older").check();
    await a.page.getByRole("button", { name: "Create my profile" }).click();
    await expect(
      a.page.getByRole("heading", { name: "E2E Junior" }),
    ).toBeVisible();
    await expect(
      a.page.getByText("doesn't count toward statistics yet"),
    ).toBeVisible();

    await a.page.getByRole("button", { name: "Create a vouch link" }).click();
    const vouchUrl = await a.page.getByLabel("Vouch link").inputValue();
    expect(vouchUrl).toContain("/vouch#token=");

    await bPage.goto(vouchUrl);
    await expect(
      bPage.getByRole("heading", { name: /^Vouch for E2E Junior/ }),
    ).toBeVisible();
    if (mobile) expect(await scrollWidth(bPage)).toBeLessThanOrEqual(375);
    await bPage.getByRole("button", { name: "Yes, I know them" }).click();
    await expect(bPage.getByRole("status")).toContainText("you vouched for");

    await a.page.goto("/me");
    await expect(
      a.page.getByText("Your profile counts toward branch statistics"),
    ).toBeVisible();

    // (4) B writes an explainer; staff publishes it; it shows on the role page.
    const body = `E2E ${stamp}: ${"I start with standup, then pair on tickets and review code. ".repeat(2)}`;
    await bPage.goto("/me");
    // The alumnus also has a letters form with a "Role" field and a "Send for review" button: stay in the explainer section.
    const explainerForm = bPage.locator("section#explainers");
    await explainerForm.getByLabel("Role", { exact: true }).selectOption({ label: roleName });
    await explainerForm.getByLabel("Your day").fill(body);
    await explainerForm.getByRole("button", { name: "Send for review" }).click();
    await expect(explainerForm.getByText("Sent for review")).toBeVisible();

    await staff.page.goto("/staff", { waitUntil: "networkidle" }); // the page must be hydrated before it is typed into
    const item = staff.page
      .getByRole("listitem")
      .filter({ hasText: `E2E ${stamp}` });
    await item.getByRole("button", { name: "Publish" }).click();
    await expect(item).toHaveCount(0);

    const roleKey = (
      (await (await bPage.request.get("/api/me/explainers")).json()) as {
        role_key: string;
      }[]
    )[0].role_key;
    await bPage.goto(`/roles/${roleKey}`);
    await expect(
      bPage.getByRole("heading", { name: /^A day as a / }),
    ).toBeVisible();
    await expect(bPage.getByText(`E2E ${stamp}`)).toBeVisible();
    await expect(bPage.getByText(`— ${bPerson.display_name}`)).toBeVisible();

    // (5) Mobile layout of the three trust pages was checked above for /staff,
    // /claim and /vouch; recheck /staff after the lists changed.
    if (mobile) {
      await staff.page.goto("/staff", { waitUntil: "networkidle" }); // the page must be hydrated before it is typed into
      expect(await scrollWidth(staff.page)).toBeLessThanOrEqual(375);
    }
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
