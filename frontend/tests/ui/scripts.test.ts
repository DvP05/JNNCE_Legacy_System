import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tokens } from "@/lib/tokens";
// @ts-expect-error -- plain ESM script without type declarations
import { parseCssTokens } from "@/scripts/check-contrast.mjs";

const root = path.resolve(__dirname, "../..");
const run = (script: string, ...args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", path.join(root, "scripts", script), ...args], {
    cwd: root,
    encoding: "utf8",
  });

describe("design token source of truth", () => {
  it("globals.css declares exactly the values in lib/tokens.ts for both themes", () => {
    const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
    const parsed = parseCssTokens(css);
    for (const theme of ["light", "dark"] as const) {
      for (const [name, value] of Object.entries(tokens[theme])) {
        expect(parsed[theme][name], `${theme} --${name}`).toBe(value.toLowerCase());
      }
    }
  });
});

describe("guard scripts", () => {
  it("check-contrast passes AA for every token pair", () => {
    const r = run("check-contrast.mjs");
    expect(r.stderr + r.stdout).toMatch(/AA/);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it("check-slop passes on the app", () => {
    const r = run("check-slop.mjs");
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it("check-slop fails with file:line on a fixture containing backdrop-filter", () => {
    const r = run("check-slop.mjs", "--fixture", "tests/fixtures/slop/glass.css");
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toMatch(/glass\.css:3/);
    expect(r.stdout + r.stderr).toMatch(/backdrop-filter/);
  });

  it("check-slop flags gradient text, big radii, heavy shadows and dangerouslySetInnerHTML in a TSX fixture", () => {
    const r = run("check-slop.mjs", "--fixture", "tests/fixtures/slop/Slop.tsx");
    expect(r.status).toBe(1);
    const out = r.stdout + r.stderr;
    expect(out).toMatch(/Slop\.tsx:4/); // bg-clip-text
    expect(out).toMatch(/Slop\.tsx:5/); // rounded-2xl
    expect(out).toMatch(/Slop\.tsx:6/); // shadow-xl
    expect(out).toMatch(/Slop\.tsx:7/); // dangerouslySetInnerHTML
    expect(out).toMatch(/Slop\.tsx:8/); // multi-hue gradient
  });
});
