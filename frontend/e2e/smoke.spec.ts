import { expect, test, type Page } from "@playwright/test";

async function searchTwins(page: Page) {
  await page.goto("/twins");
  await page.getByLabel("Semester").selectOption("5");
  const input = page.getByLabel("Courses, skills, projects");
  for (const tag of ["Machine Learning", "Python", "DBMS"]) {
    await input.fill(tag);
    await input.press("Enter");
  }
  await page.getByRole("button", { name: "Find my twins" }).click();
  await expect(page.getByTestId("twin-card")).toHaveCount(5);
}

const scrollWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth);

test("roles list and ML Engineer pathway", async ({ page }) => {
  await page.goto("/roles");
  const links = page.locator('a[href^="/roles/"]');
  expect(await links.count()).toBeGreaterThanOrEqual(6);
  await page.getByRole("link", { name: /ML Engineer/ }).click();
  await expect(page.getByText(/Based on \d+ seniors/)).toBeVisible();
});

test("twins search returns 5 twin cards", async ({ page }) => {
  await searchTwins(page);
});

test("no horizontal scroll on phone width", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile only");
  await page.goto("/roles");
  expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
  await page.goto("/roles/ml-engineer");
  await expect(page.getByText(/Based on \d+ seniors/)).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
  await searchTwins(page);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
});
