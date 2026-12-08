import path from "node:path";
import { expect, test } from "next/experimental/testmode/playwright";
import type { Page, TestInfo } from "@playwright/test";
import type { RiverResult } from "@/lib/api";
import { createProfile, eraseProfile, pinTheme, scrollWidth, searchTwins, signIn, type Theme } from "./helpers";

// Full-page screenshots for human review (git-ignored), one per project × theme × page.
const SCREENS = path.resolve(__dirname, "../test-results/screens");

test.setTimeout(120_000);

async function capture(page: Page, info: TestInfo, theme: Theme, name: string) {
  // No sideways page scroll at either width (375 on mobile, the 1280 desktop viewport).
  expect(await scrollWidth(page), `${name} scrollWidth`).toBeLessThanOrEqual(page.viewportSize()!.width);
  // From the top (a reload restores the scroll, which would leave sticky bars mid-page), without
  // the Next dev-tools badge (dev server only).
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.join(SCREENS, `${info.project.name}-${theme}-${name}.png`),
    fullPage: true,
    style: "nextjs-portal { display: none !important; }",
  });
}

for (const theme of ["light", "dark"] as Theme[]) {
  test(`key pages, ${theme} theme`, async ({ page }, info) => {
    await pinTheme(page, theme);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await capture(page, info, theme, "landing");

    await page.goto("/roles");
    await expect(page.locator("path[data-link]").first()).toBeAttached(); // the River draws ≥1 link
    await capture(page, info, theme, "roles");

    await page.goto("/roles/ml-engineer");
    await expect(page.getByText(/Based on \d+ seniors/)).toBeVisible();
    await capture(page, info, theme, "role-ml-engineer");

    await searchTwins(page);
    await capture(page, info, theme, "twins-results");

    await page.goto("/explore?view=list");
    await expect(page.getByRole("region", { name: "Roles" })).toBeVisible();
    await expect(page.locator("[data-testid=constellation-graph]")).toHaveCount(0);
    await capture(page, info, theme, "explore-list");

    await page.goto("/login");
    await expect(page.getByLabel("Email")).toBeVisible();
    await capture(page, info, theme, "login");
  });
}

test("/me signed in, light and dark", async ({ page }, info) => {
  const email = `e2e-visual-${info.project.name}-${Date.now()}@example.com`;
  await signIn(page, email);
  await createProfile(page, "Visual Tester");
  for (const theme of ["light", "dark"] as Theme[]) {
    await page.evaluate((t) => localStorage.setItem("legacy-theme", t), theme);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Visual Tester" })).toBeVisible();
    await capture(page, info, theme, "me");
  }
  if (info.project.name === "desktop") {
    // The signed-in header is the widest: it must fit the narrowest desktop-nav widths too.
    for (const width of [768, 1024, 1279]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await scrollWidth(page), `/me header at ${width}px`).toBeLessThanOrEqual(width);
    }
  }
  await eraseProfile(page, email);
});

test("Constellation: the graph draws a canvas and the list toggle works", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "graph mode is checked on desktop");
  await page.goto("/explore");
  await expect(page.locator("[data-testid=constellation-graph] canvas").first()).toBeAttached({ timeout: 20_000 });
  await capture(page, info, "light", "explore-graph");
  await page.getByRole("button", { name: "View as list" }).click();
  await expect(page.getByRole("region", { name: "Roles" })).toBeVisible();
  await expect(page.locator("[data-testid=constellation-graph]")).toHaveCount(0);
  await page.getByRole("button", { name: "View as graph" }).click();
  await expect(page.locator("[data-testid=constellation-graph] canvas").first()).toBeAttached({ timeout: 20_000 });
});

/** A River with 10 values at stages 1 and 3: wider than a phone, so the River must scroll inside its card. */
function wideRiver(): RiverResult {
  const ten = Array.from({ length: 10 }, (_, i) => i + 1);
  return {
    branch_code: "CSE",
    total_people: 50,
    nodes: [
      ...ten.map((i) => ({ id: `1:p${i}`, stage: 1 as const, label: `Project area ${i}`, people: 5, role_key: null })),
      { id: "2:i", stage: 2 as const, label: "Product companies", people: 50, role_key: null },
      ...ten.map((i) => ({ id: `3:r${i}`, stage: 3 as const, label: `Outcome ${i}`, people: 5, role_key: null })),
    ],
    links: [
      ...ten.map((i) => ({ source: `1:p${i}`, target: "2:i", people: 5 })),
      ...ten.map((i) => ({ source: "2:i", target: `3:r${i}`, people: 5 })),
    ],
    hidden_links: 0,
    suppressed: false,
    highlight_role_key: null,
  };
}

test("River with 10 values per stage: the page never scrolls sideways at 375px", async ({ page, next }, info) => {
  test.skip(info.project.name !== "mobile", "phone width only");
  // Stand in the server-side River fetch (seed data folds into ~6 nodes; this needs 10).
  next.onFetch((req) =>
    /\/api\/branches\/CSE\/river/.test(req.url) ? Response.json(wideRiver()) : "continue",
  );
  await page.goto("/roles");
  await expect(page.locator("svg[data-orientation=vertical]")).toBeVisible();
  await expect(page.getByText("Project area 10").first()).toBeAttached();
  await expect(page.getByText("Outcome 10").first()).toBeAttached();
  const box = page.locator("svg[data-orientation]").locator("xpath=..");
  const [inner, outer] = await box.evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(inner, "the River's own box scrolls").toBeGreaterThan(outer);
  await capture(page, info, "light", "roles-wide-river");
});
