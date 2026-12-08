// Anti-slop gate for the Legacy Ledger (/.ux-profile.md "Banned" + global constraints).
// Scans app/ and components/ (incl. app/globals.css) line by line and exits 1
// with file:line on any hit. `--fixture <path>` scans just that file (tests).
//
// These are deliberately simple line heuristics: they catch the common ways the
// banned looks get written in Tailwind/CSS. They don't replace review.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const SCAN_DIRS = ["app", "components"];
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".css"]);

// The single allowed dangerouslySetInnerHTML: the constant pre-paint theme
// bootstrap in app/layout.tsx (no user data; see lib/theme.ts).
const INNER_HTML_ALLOW = {
  file: "app/layout.tsx",
  line: /dangerouslySetInnerHTML=\{\{\s*__html:\s*THEME_BOOTSTRAP\s*\}\}/,
};

const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color-mix)\(|var\(--[\w-]+\)|\b(?:red|orange|yellow|green|blue|purple|pink|violet|indigo|cyan|teal|magenta|white|black)\b/g;

/** Count distinct, non-transparent colour stops in a CSS gradient call on this line. */
function gradientHues(line) {
  const m = line.match(/(?:linear|radial)-gradient\((.*)\)/);
  if (!m) return 0;
  const stops = new Set(
    (m[1].match(COLOR) ?? []).map((s) => s.toLowerCase()).filter((s) => s !== "transparent"),
  );
  return stops.size;
}

/** rules: [id, message, test(line, ctx) => boolean] */
const RULES = [
  ["backdrop-filter", "glassmorphism (backdrop-filter / backdrop-blur)", (l) =>
    /backdrop-filter\s*:|\bbackdrop-(?:blur|brightness|contrast|saturate|filter)\b/.test(l)],
  ["conic-gradient", "conic gradient", (l) => /conic-gradient\(|\bbg-conic\b/.test(l)],
  ["multi-hue-gradient", "multi-hue gradient (use one flat colour; single-hue fades only)", (l) =>
    gradientHues(l) >= 2 ||
    (/\bbg-(?:gradient|linear|radial)-/.test(l) && /\bvia-/.test(l)) ||
    (/\bbg-(?:gradient|linear|radial)-/.test(l) && /\bfrom-(?!transparent)/.test(l) && /\bto-(?!transparent)/.test(l))],
  ["radial-glow", "radial gradient (blob/glow)", (l) => /radial-gradient\(|\bbg-radial\b/.test(l)],
  ["gradient-text", "gradient text (background-clip: text)", (l) =>
    /background-clip\s*:\s*text|\bbg-clip-text\b/.test(l)],
  ["radius", "border radius above 10px", (l) => {
    if (/\brounded(?:-[trblxyse]{1,2})?-(?:2xl|3xl|4xl|full)\b/.test(l)) return true;
    for (const m of l.matchAll(/\brounded(?:-[trblxyse]{1,2})?-\[(\d+(?:\.\d+)?)(px|rem)\]/g)) {
      const px = m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]);
      if (px > 10) return true;
    }
    const css = l.match(/border-(?:[\w-]+-)?radius\s*:\s*([^;]+)/);
    if (css) {
      for (const m of css[1].matchAll(/(\d+(?:\.\d+)?)(px|rem|em|%)/g)) {
        const v = Number(m[1]);
        if (m[2] === "%" ? v > 0 : (m[2] === "px" ? v : v * 16) > 10) return true;
      }
    }
    return false;
  }],
  ["heavy-shadow", "glow / heavy shadow (only 0 1px 2px rgb(0 0 0 / 0.05) is allowed)", (l) => {
    if (/\b(?:shadow-(?:md|lg|xl|2xl|inner)|drop-shadow(?:-\w+)?|text-shadow)\b/.test(l)) return true;
    if (/\bshadow-\[/.test(l)) return true;
    const m = l.match(/box-shadow\s*:\s*([^;]+)/);
    return !!m && !/^\s*(?:none|0 1px 2px rgb\(0 0 0 \/ 0\.05\)|var\(--[\w-]+\))\s*$/.test(m[1]);
  }],
  ["blur", "blur filter (glow/blob)", (l) =>
    /(?:^|[^-\w])filter\s*:\s*[^;]*blur\(/.test(l) ||
    (/className=|class=|@apply|cn\(/.test(l) &&
      /(?:^|["'`\s])blur(?:-(?:xs|sm|md|lg|xl|2xl|3xl|\[[^\]]+\]))?(?=["'`\s]|$)/.test(l))],
  ["grain", "film grain / noise overlay", (l) => /feTurbulence|\bnoise\.(?:png|svg|webp)\b|\bgrain\b/i.test(l)],
  ["tilted-chip", "tilted sticker chip", (l) => /className=.*\b-?rotate-(?:[1-9]|\[)/.test(l)],
  ["cartoon", "cartoon / illustrated people", (l) =>
    /\b(?:undraw|storyset|humaaans|open-peeps|blush\.design|lottie)\b/i.test(l) || /illustration[\w-]*\.(?:svg|png|webp)/i.test(l)],
  ["preloader", "blocking preloader / splash screen", (l) =>
    /\b(?:preloader|splash-?screen)\b/i.test(l) || (/\bfixed inset-0\b/.test(l) && /animate-(?:spin|pulse)/.test(l))],
  ["inner-html", "dangerouslySetInnerHTML (render user text as text)", (l, ctx) =>
    /dangerouslySetInnerHTML/.test(l) && !(ctx.rel === INNER_HTML_ALLOW.file && INNER_HTML_ALLOW.line.test(l))],
  ["input-icon", "icon inside an input (only search magnifier / clear allowed)", (l, ctx) =>
    ctx.hasInput && /\babsolute\b/.test(l) && /<svg|Icon\b/.test(l) && !/search|clear|magnif/i.test(l)],
  ["small-orange-text", "Path-orange text below 24px (fails contrast) — use text-path only with ≥text-2xl", (l) =>
    /\btext-path\b/.test(l) && !/\btext-(?:2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)\b|\btext-\[(?:[3-9]\d|2[4-9])px\]|\btext-\[clamp/.test(l)],
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (EXTS.has(path.extname(name))) out.push(p);
  }
  return out;
}

export function scanFile(file) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  const text = readFileSync(file, "utf8");
  const ctx = { rel, hasInput: /<input\b|<Field\b/.test(text) };
  const hits = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [id, msg, test] of RULES) {
      if (test(line, ctx)) hits.push({ file: rel, line: i + 1, id, msg, text: line.trim() });
    }
  });
  return hits;
}

function main(argv) {
  const fi = argv.indexOf("--fixture");
  const files =
    fi >= 0 && argv[fi + 1]
      ? [path.resolve(root, argv[fi + 1])]
      : SCAN_DIRS.flatMap((d) => walk(path.join(root, d)));
  const hits = files.flatMap(scanFile);
  for (const h of hits) console.log(`${h.file}:${h.line}  [${h.id}] ${h.msg}\n    ${h.text}`);
  if (hits.length) {
    console.log(`\ncheck-slop: ${hits.length} hit(s) in ${files.length} file(s).`);
    process.exit(1);
  }
  console.log(`check-slop: clean (${files.length} files scanned).`);
}

main(process.argv.slice(2));
