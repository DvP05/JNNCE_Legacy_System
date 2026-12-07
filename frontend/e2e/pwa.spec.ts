import { expect, test } from "@playwright/test";

test("manifest is served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBeTruthy();
  const m = await res.json();
  expect(m.name).toBe("JNNCE Legacy");
  expect(m.short_name).toBe("Legacy");
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { sizes: string }) => i.sizes).sort()).toEqual([
    "192x192",
    "512x512",
  ]);
});

test("service worker registers and serves the offline page", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Wait until the worker controls this page (it claims on activate).
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);

  await context.setOffline(true);
  await page.goto("/roles").catch(() => {});
  await expect(page.getByText("You're offline")).toBeVisible();
  await context.setOffline(false);
});

test("the worker never caches personal or API routes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      for (const r of await c.keys()) out.push(new URL(r.url).pathname);
    }
    return out;
  });
  for (const p of cached) {
    expect(p).not.toMatch(/^\/(api|me|staff|vouch|claim)(\/|$)/);
  }
  expect(cached).toContain("/offline");
});
