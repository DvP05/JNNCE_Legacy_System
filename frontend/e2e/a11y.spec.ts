import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createProfile, eraseProfile, pinTheme, searchTwins, signIn, type Theme } from "./helpers";

test.setTimeout(120_000);

const THEMES: Theme[] = ["light", "dark"];

/** Run axe on the current page; fail with a readable list of serious/critical violations. */
async function expectNoSeriousViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${label}: [${v.impact}] ${v.id} (${v.help}) at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(bad, bad.join("\n")).toEqual([]);
}

const PUBLIC: { path: string; ready: (page: Page) => Promise<void> }[] = [
  { path: "/", ready: (p) => expect(p.getByRole("heading", { level: 1 })).toBeVisible() },
  { path: "/roles", ready: (p) => expect(p.locator("path[data-link]").first()).toBeAttached() },
  { path: "/roles/software-engineer", ready: (p) => expect(p.getByText(/Based on \d+ seniors/)).toBeVisible() },
  { path: "/explore", ready: (p) => expect(p.getByRole("button", { name: /^View as (list|graph)$/ })).toBeVisible() },
  { path: "/login", ready: (p) => expect(p.getByLabel("Email")).toBeVisible() },
];

for (const theme of THEMES) {
  test(`axe: public routes, ${theme} theme`, async ({ page }) => {
    await pinTheme(page, theme);
    for (const { path, ready } of PUBLIC) {
      await page.goto(path);
      await ready(page);
      await expect(page.locator("html"), `${path}: theme class`).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      await expectNoSeriousViolations(page, `${path} (${theme})`);
    }
    // /explore drawn as the list as well as the graph (the default depends on the device).
    await page.goto("/explore?view=list");
    await expect(page.getByRole("region", { name: "Roles" })).toBeVisible();
    await expectNoSeriousViolations(page, `/explore?view=list (${theme})`);
    // /twins empty and with results.
    await page.goto("/twins");
    await expectNoSeriousViolations(page, `/twins (${theme})`);
    await searchTwins(page);
    await expectNoSeriousViolations(page, `/twins results (${theme})`);
  });
}

test("axe: /me signed in (new and with a profile), light and dark", async ({ page }, info) => {
  const email = `e2e-a11y-${info.project.name}-${Date.now()}@example.com`;
  await signIn(page, email);
  const eachTheme = async (what: string) => {
    for (const theme of THEMES) {
      await page.evaluate((t) => localStorage.setItem("legacy-theme", t), theme);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, `/me ${what} (${theme})`);
    }
  };
  await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
  await eachTheme("new");
  await createProfile(page, "A11y Tester");
  await eachTheme("with a profile");
  await eraseProfile(page, email);
});
