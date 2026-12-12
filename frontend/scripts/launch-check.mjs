// Launch check: Lighthouse (mobile, simulated Slow 4G, 4x CPU) against a running `next start`.
//
//   node scripts/launch-check.mjs [--label after] [--runs 3] [--base http://localhost:3000]
//
// Needs the API and a production web server running against a demo-seeded database
// (`python -m app.seed --demo`) with EMAIL_BACKEND=file, and a Chrome (set CHROME_PATH if
// Lighthouse cannot find one). Signed-in pages use the demo accounts: a sign-in link is
// requested through the API and read from the file outbox, so no password or token is stored.
// Writes JSON summaries to test-results/lighthouse/<label>/ (git-ignored) and prints a table.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const BASE = arg("base", "http://localhost:3000");
const API = arg("api", "http://localhost:8000");
const LABEL = arg("label", "run");
const RUNS = Number(arg("runs", "3"));
const OUTBOX = process.env.EMAIL_OUTBOX_DIR ?? path.resolve(root, "../backend/.outbox");
const OUT = path.join(root, "test-results", "lighthouse", LABEL);
const LH = path.join(root, "node_modules", "lighthouse", "cli", "index.js");

const TARGETS = { lcp: 3000, tbt: 300, cls: 0.1, a11y: 95 };

async function sessionCookie(email) {
  const started = Date.now();
  const r = await fetch(`${API}/api/auth/request-link`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ email }),
  });
  if (r.status !== 202) throw new Error(`request-link for ${email}: ${r.status}`);
  for (let i = 0; i < 40; i++) {
    const files = fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX).filter((f) => f.endsWith(".json")) : [];
    for (const f of files.sort().reverse()) {
      const p = path.join(OUTBOX, f);
      if (fs.statSync(p).mtimeMs < started - 2000) continue;
      const mail = JSON.parse(fs.readFileSync(p, "utf8"));
      const m = mail.to === email && /#token=([\w-]+)/.exec(mail.body);
      if (!m) continue;
      const v = await fetch(`${API}/api/auth/verify`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE },
        body: JSON.stringify({ token: m[1] }),
      });
      if (!v.ok) throw new Error(`verify for ${email}: ${v.status}`);
      return v.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error(`no sign-in email for ${email} in ${OUTBOX}`);
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function lighthouse(url, cookie, file) {
  const args = [
    LH, url, "--output=json", `--output-path=${file}`, "--quiet",
    "--only-categories=performance,accessibility",
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu',
  ];
  if (cookie) args.push(`--extra-headers=${JSON.stringify({ Cookie: cookie })}`);
  const r = spawnSync(process.execPath, args, { encoding: "utf8", stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error(`lighthouse failed for ${url} (exit ${r.status})`);
  const lhr = JSON.parse(fs.readFileSync(file, "utf8"));
  const a = lhr.audits;
  return {
    perf: Math.round((lhr.categories.performance.score ?? 0) * 100),
    a11y: Math.round((lhr.categories.accessibility.score ?? 0) * 100),
    lcp: a["largest-contentful-paint"].numericValue,
    tbt: a["total-blocking-time"].numericValue,
    cls: a["cumulative-layout-shift"].numericValue,
    bytes: a["total-byte-weight"].numericValue,
    finalUrl: lhr.finalDisplayedUrl,
    runtimeError: lhr.runtimeError?.message ?? null,
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const student = await sessionCookie("student01@example.com");
  const proctor = await sessionCookie("proctor1@example.com");
  const pages = [
    { name: "home", path: "/" },
    { name: "roles", path: "/roles" },
    { name: "role", path: "/roles/software-engineer" },
    { name: "me", path: "/me", cookie: student },
    { name: "proctor", path: "/proctor", cookie: proctor },
    { name: "card", path: "/card/demoalumni01" },
  ];
  const rows = [];
  for (const pg of pages) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(lighthouse(BASE + pg.path, pg.cookie, path.join(OUT, `${pg.name}-${i + 1}.json`)));
    const bad = runs.find((r) => r.runtimeError || !r.finalUrl.endsWith(pg.path));
    if (bad) throw new Error(`${pg.path} did not load as expected: ${bad.runtimeError ?? bad.finalUrl}`);
    rows.push({
      page: pg.path,
      perf: median(runs.map((r) => r.perf)),
      a11y: median(runs.map((r) => r.a11y)),
      lcp: Math.round(median(runs.map((r) => r.lcp))),
      tbt: Math.round(median(runs.map((r) => r.tbt))),
      cls: Number(median(runs.map((r) => r.cls)).toFixed(3)),
      kb: Math.round(median(runs.map((r) => r.bytes)) / 1024),
    });
  }
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ label: LABEL, runs: RUNS, targets: TARGETS, rows }, null, 2));
  console.log(`\nLaunch check "${LABEL}" (median of ${RUNS}; targets LCP<=${TARGETS.lcp} ms, TBT<=${TARGETS.tbt} ms, CLS<=${TARGETS.cls}, a11y>=${TARGETS.a11y})`);
  console.log("page".padEnd(26) + "perf  a11y  LCP ms  TBT ms  CLS    KB   misses");
  for (const r of rows) {
    const miss = [r.lcp > TARGETS.lcp && "LCP", r.tbt > TARGETS.tbt && "TBT", r.cls > TARGETS.cls && "CLS", r.a11y < TARGETS.a11y && "A11Y"].filter(Boolean);
    console.log(
      r.page.padEnd(26) + String(r.perf).padEnd(6) + String(r.a11y).padEnd(6) + String(r.lcp).padEnd(8) +
        String(r.tbt).padEnd(8) + String(r.cls).padEnd(7) + String(r.kb).padEnd(5) + (miss.join(",") || "ok"),
    );
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
