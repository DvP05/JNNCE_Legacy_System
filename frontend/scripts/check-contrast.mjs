// WCAG contrast gate for the Legacy Ledger tokens.
// Reads the token values from lib/tokens.ts (Node >= 22.18 strips the types),
// checks that app/globals.css declares the same values, then computes the
// contrast ratio for every pair in `contrastPairs` in both themes.
// Exit 1 on any pair below its minimum or on any CSS/token drift.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

function channel(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Parse `--name: #hex;` declarations from the `:root {` and `.dark {` blocks. */
export function parseCssTokens(css) {
  const out = { light: {}, dark: {} };
  const blocks = { light: /(^|\n):root\s*\{([^}]*)\}/, dark: /(^|\n)\.dark\s*\{([^}]*)\}/ };
  for (const [theme, re] of Object.entries(blocks)) {
    const m = css.match(re);
    if (!m) continue;
    for (const d of m[2].matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
      out[theme][d[1]] = d[2].toLowerCase();
    }
  }
  return out;
}

async function main() {
  const { tokens, contrastPairs } = await import(
    pathToFileURL(path.join(root, "lib", "tokens.ts")).href
  );
  const css = readFileSync(path.join(root, "app", "globals.css"), "utf8");
  const parsed = parseCssTokens(css);
  let failures = 0;

  for (const theme of ["light", "dark"]) {
    for (const [name, value] of Object.entries(tokens[theme])) {
      if (parsed[theme][name] !== value.toLowerCase()) {
        console.error(
          `DRIFT  ${theme} --${name}: tokens.ts ${value} vs globals.css ${parsed[theme][name] ?? "(missing)"}`,
        );
        failures++;
      }
    }
  }

  for (const theme of ["light", "dark"]) {
    console.log(`\n${theme.toUpperCase()}`);
    for (const { fg, bg, min, use } of contrastPairs) {
      const ratio = contrastRatio(tokens[theme][fg], tokens[theme][bg]);
      const ok = ratio >= min;
      if (!ok) failures++;
      console.log(
        `${ok ? "pass" : "FAIL"}  ${ratio.toFixed(2).padStart(5)}:1 (min ${min})  ${fg} on ${bg}  — ${use}`,
      );
    }
  }

  if (failures) {
    console.error(`\n${failures} problem(s): tokens fail WCAG AA or drift from globals.css.`);
    process.exit(1);
  }
  console.log(`\nAll ${contrastPairs.length * 2} token pairs meet WCAG AA in both themes.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
