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

test("Legacy Constellation: graph, search-to-focus, list", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto("/explore");
  await expect(page.getByRole("heading", { name: "Legacy Constellation" })).toBeVisible();
  await expect(page.locator("[data-testid=constellation-graph] canvas").first()).toBeAttached({ timeout: 20_000 });
  await expect(page.getByText(/smaller connections? hidden to protect privacy/)).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Find in the constellation" });
  await search.fill("software eng");
  await page.getByRole("list", { name: "Matches" }).getByRole("button", { name: /^Software Engineer\s*Role/ }).click();
  const panel = page.getByTestId("constellation-panel");
  await expect(panel.getByRole("heading", { name: "Software Engineer" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Software Engineer" })).toBeFocused();
  await expect(panel.getByText("Seniors here also had:")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open role" })).toHaveAttribute("href", "/roles/software-engineer");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(search).toBeFocused();
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  await page.getByRole("button", { name: "View as list" }).click();
  await expect(page.getByRole("region", { name: "Roles" })).toBeVisible();
  await expect(page.locator("[data-testid=constellation-graph]")).toHaveCount(0);
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);
});

test("Legacy Constellation falls back to the list under reduced motion", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3000/explore");
  await expect(page.getByRole("region", { name: "Roles" })).toBeVisible();
  await expect(page.getByText(/reduced motion/)).toBeVisible();
  await expect(page.getByRole("button", { name: "View as graph" })).toBeVisible();
  await ctx.close();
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

test("header search: suggestions, the results page, and a pick focusing its node", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto("/roles");
  if (mobile) await page.getByRole("button", { name: "Open search" }).click();
  const box = page.getByRole("combobox", { name: "Search", exact: true });
  await box.fill("mach");
  const option = page.getByRole("listbox", { name: "Suggestions" }).getByRole("option", { name: /^Machine Learning\s*Course/ });
  await expect(option).toBeVisible();
  await expect(option).toContainText(/Course · (\d+ seniors|fewer than 5)/);
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  // Enter without choosing: the grouped results page.
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=mach$/);
  const courses = page.getByRole("region", { name: "Courses" });
  await expect(courses.getByRole("link", { name: /Machine Learning/ })).toHaveAttribute(
    "href",
    "/explore#node=course:machine-learning",
  );
  if (mobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(375);

  // Choosing a suggestion: its Constellation node opens, heading focused.
  if (mobile) await page.getByRole("button", { name: "Open search" }).click();
  await box.fill("machine");
  await expect(option).toBeVisible();
  await box.press("ArrowDown");
  await expect(box).toHaveAttribute("aria-activedescendant", /.+/);
  await option.click();
  await expect(page).toHaveURL(/\/explore#node=course:machine-learning$/);
  const panel = page.getByTestId("constellation-panel");
  await expect(panel.getByRole("heading", { name: "Machine Learning" })).toBeFocused({ timeout: 20_000 });
});
