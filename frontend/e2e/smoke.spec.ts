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

test("River of Paths on the roles list and a role page", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto("/roles");
  await expect(page.getByRole("heading", { name: "How seniors' paths flowed" })).toBeVisible();
  const svg = page.locator("svg[data-orientation]");
  await expect(svg).toHaveAttribute("data-orientation", mobile ? "vertical" : "horizontal");
  expect(await page.locator("path[data-link]").count()).toBeGreaterThan(0);
  await expect(page.locator(".river-link-highlight")).toHaveCount(0);
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  await page.goto("/roles/software-engineer");
  await expect(page.locator("svg[data-orientation]")).toBeVisible();
  expect(await page.locator(".river-link-highlight").count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "View as table" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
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
