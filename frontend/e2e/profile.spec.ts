import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { latestLink } from "./helpers";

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

test.setTimeout(120_000); // the dev server compiles on demand: slow while other specs load it

test("sign in, build a profile and timeline, export, erase", async ({
  page,
}, testInfo) => {
  const email = `e2e-${testInfo.project.name}-${Date.now()}@example.com`;
  const mobile = testInfo.project.name === "mobile";

  if (mobile) {
    await page.goto("/login");
    expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
  }

  await signIn(page, email);
  await expect(
    page.getByRole("heading", { name: "Create your profile" }),
  ).toBeVisible();
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  // Profile: public, CSE, 2024
  await page.getByLabel("Display name").fill("E2E Tester");
  await page.getByLabel("Batch year").fill("2024");
  await page.getByLabel("Branch").selectOption("CSE");
  await page.getByLabel("Visibility").selectOption("public_campus");
  await page
    .getByLabel("Store my profile so juniors can learn from my path (required)")
    .check();
  await page
    .getByLabel(
      "Show my name on seniors lists and Path Twins (you can turn this off any time)",
    )
    .first()
    .check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Create my profile" }).click();
  await expect(
    page.getByRole("heading", { name: "E2E Tester" }),
  ).toBeVisible();

  // Course: Machine Learning, semester 5
  await page.getByLabel("Kind").selectOption("course");
  await page.getByLabel("Name", { exact: true }).fill("Machine Learning");
  await page.getByLabel("Semester").selectOption("5");
  await page.getByRole("button", { name: "Add to timeline" }).click();
  await expect(page.getByText("Machine Learning").first()).toBeVisible();

  // Job: Data Analyst at TCS
  await page.getByLabel("Kind").selectOption("job");
  await page.getByLabel("Role", { exact: true }).fill("Data Analyst");
  await page.getByLabel("Company").fill("TCS");
  await page.getByRole("button", { name: "Add to timeline" }).click();
  await expect(page.getByText("Data Analyst").first()).toBeVisible();

  // Persisted across reload
  await page.reload();
  await expect(page.getByText("Machine Learning").first()).toBeVisible();
  await expect(page.getByText("Data Analyst").first()).toBeVisible();
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  // Export
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadPromise;
  const file = await download.path();
  expect(fs.readFileSync(file, "utf8")).toContain("Data Analyst");

  // Erase
  await page
    .getByRole("button", { name: "Delete my profile and data" })
    .click();
  await page.getByLabel("Type your email to confirm").fill(email);
  await page
    .getByRole("button", { name: `Delete everything for ${email}` })
    .click();
  await expect(page).toHaveURL(/\/$/, { timeout: 60_000 }); // erase, then a cold dev compile of "/"
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});
