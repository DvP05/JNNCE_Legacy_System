import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isLowEndDevice } from "@/lib/device";

describe("isLowEndDevice", () => {
  it.each([
    [{ deviceMemory: 2, hardwareConcurrency: 8 }, true],
    [{ deviceMemory: 8, hardwareConcurrency: 4 }, true],
    [{ deviceMemory: 4, hardwareConcurrency: 8 }, false],
    [{ hardwareConcurrency: 8 }, false], // deviceMemory missing (Firefox/Safari)
    [{ deviceMemory: 1 }, true],
    [{}, false],
  ])("%o → %s", (nav, low) => {
    expect(isLowEndDevice(nav)).toBe(low);
  });
});

// sigma / graphology may only be reached through ConstellationLoader's
// next/dynamic import, so no other route pulls them into its first-load JS.
// (The build output is checked as well: see the task report.)
describe("constellation chunk isolation (source)", () => {
  const root = path.resolve(__dirname, "..");
  const files = ["app", "components", "lib"].flatMap(function walk(dir: string): string[] {
    const abs = path.join(root, dir);
    return readdirSync(abs).flatMap((name) => {
      const rel = path.join(dir, name);
      return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : /\.tsx?$/.test(name) ? [rel] : [];
    });
  });
  const src = (f: string) => readFileSync(path.join(root, f), "utf8");

  it("only components/Constellation.tsx imports sigma / graphology", () => {
    const users = files.filter((f) => /from ["'](?:sigma|graphology)[^"']*["']/.test(src(f)));
    expect(users.map((f) => f.split(path.sep).join("/"))).toEqual(["components/Constellation.tsx"]);
  });

  it("Constellation.tsx is only loaded via next/dynamic with ssr:false", () => {
    const importers = files.filter((f) => /["']@\/components\/Constellation["']|["']\.\/Constellation["']/.test(src(f)));
    expect(importers.map((f) => f.split(path.sep).join("/"))).toEqual(["components/ConstellationLoader.tsx"]);
    const loader = src("components/ConstellationLoader.tsx");
    expect(loader).toMatch(/dynamic\(\s*\(\)\s*=>\s*import\(["']\.\/Constellation["']\)[\s\S]*ssr:\s*false/);
    expect(loader).not.toMatch(/^import[^\n]*["']\.\/Constellation["']/m);
  });
});
