import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { OUTBOX_DIR } from "./outbox";

const LINK_RE = /https?:\/\/\S+\/auth\/verify#token=[\w-]+/;

function newestLink(email: string, re: RegExp = LINK_RE): string | null {
  if (!fs.existsSync(OUTBOX_DIR)) return null;
  const files = fs
    .readdirSync(OUTBOX_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const p = path.join(OUTBOX_DIR, f);
      return { p, t: fs.statSync(p).mtimeMs };
    })
    .sort((a, b) => b.t - a.t);
  for (const { p } of files) {
    try {
      const mail = JSON.parse(fs.readFileSync(p, "utf8")) as {
        to: string;
        body: string;
      };
      if (mail.to === email) {
        const m = re.exec(mail.body);
        if (m) return m[0];
      }
    } catch {
      // file still being written; try again on the next poll
    }
  }
  return null;
}

/** Poll the file outbox (up to ~10 s) for the newest sign-in link sent to `email`. */
export async function latestLink(email: string): Promise<string> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const link = newestLink(email);
    if (link) return link;
    if (Date.now() > deadline)
      throw new Error(`no sign-in email for ${email} in ${OUTBOX_DIR}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Poll the file outbox for the newest claim-invite link (`/claim#token=…`) sent to `email`. */
export async function latestClaimLink(email: string): Promise<string> {
  const re = /https?:\/\/\S+\/claim#token=[\w-]+/;
  const deadline = Date.now() + 20_000;
  for (;;) {
    const link = newestLink(email, re);
    if (link) return link;
    if (Date.now() > deadline) throw new Error(`no claim invite for ${email} in ${OUTBOX_DIR}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Magic-link sign-in through the file outbox; ends on /me. Use a fresh email (60 s rate limit per address). */
export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText(email);
  await page.goto(await latestLink(email));
  await expect(page.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  await page.getByRole("button", { name: /^Continue as / }).click();
  await expect(page).toHaveURL(/\/me$/);
}

/** /twins: semester 5 with three seed tags → five twin cards. */
export async function searchTwins(page: Page) {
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

export const scrollWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

export type Theme = "light" | "dark";

/** Pin the theme before any page script runs (the pre-paint bootstrap reads this key). */
export async function pinTheme(page: Page, theme: Theme) {
  await page.addInitScript((t) => localStorage.setItem("legacy-theme", t), theme);
}

/** On /me after signIn: an anonymous (aggregate-only) profile with one course, so /me shows its full layout. */
export async function createProfile(page: Page, name: string) {
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Batch year").fill("2024");
  await page.getByLabel("Branch").selectOption("CSE");
  await page.getByLabel("Store my profile so juniors can learn from my path (required)").check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Create my profile" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByLabel("Kind").selectOption("course");
  await page.getByLabel("Name", { exact: true }).fill("Machine Learning");
  await page.getByLabel("Semester").selectOption("5");
  await page.getByRole("button", { name: "Add to timeline" }).click();
  await expect(page.getByText("Machine Learning").first()).toBeVisible();
}

/** Erase the signed-in profile so e2e runs don't add people to the seed's aggregates. */
export async function eraseProfile(page: Page, email: string) {
  await page.goto("/me");
  await page.getByRole("button", { name: "Delete my profile and data" }).click();
  await page.getByLabel("Type your email to confirm").fill(email);
  await page.getByRole("button", { name: `Delete everything for ${email}` }).click();
  await expect(page).toHaveURL(/\/$/);
}
