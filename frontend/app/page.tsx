import type { ReactNode } from "react";
import Link from "next/link";
import { RoleLedger } from "@/components/RoleLedger";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FileLabel } from "@/components/ui/FileLabel";
import { LiveMeta } from "@/components/ui/LiveMeta";
import { Marquee } from "@/components/ui/Marquee";
import { container } from "@/components/ui/Page";
import { PathLine } from "@/components/ui/PathLine";
import { RevealText } from "@/components/ui/RevealText";
import type { RoleSummary } from "@/lib/api";
import { getRoles, getTopEntities } from "@/lib/session";
import { cn } from "@/lib/utils";
import { PILOT_BRANCH } from "@/lib/branches";

const K_MIN = 5;
const TOP_ROLES = 6;
const MIN_MARQUEE = 4;

const MANIFESTO =
  "Every senior who left JNNCE took a path — the electives they picked, the projects they built, " +
  "the internships that turned into offers. This ledger keeps those paths, honestly and anonymously, " +
  "so you can choose yours with evidence instead of guesswork.";

const STEPS = [
  {
    title: "Find your twins",
    body: "Tell us your semester and what you've studied so far. We find seniors who stood where you stand now.",
  },
  {
    title: "Read the paths",
    body: "See the courses, internships and skills behind each role — counted only where at least 5 seniors share them.",
  },
  {
    title: "Ask a senior's note",
    body: "Seniors write short notes on what a day in their role is really like. Read them before you pick a direction.",
  },
] as const;

// Hero → section 01: starts under the CTAs, sweeps across and drops down the right edge.
const HERO_PATH =
  "M4 30 C 180 6, 330 118, 540 104 S 860 20, 1010 70 S 1176 170, 1192 268";
// Section 02: a wave crossing the midline at each column's left edge (x = 0, 400, 800).
const STEPS_PATH = "M4 40 C 130 4, 270 76, 400 40 S 670 4, 800 40 S 1070 76, 1196 40";

// Size utilities reset line-height when merged, so callers pass size first and `lead` last.
const display = "font-display font-extrabold tracking-[-0.02em] text-ink";
const lead = "leading-[0.95]";

function settled<T>(r: PromiseSettledResult<T>, fallback: T): T {
  return r.status === "fulfilled" ? r.value : fallback;
}

function Section({
  n,
  label,
  title,
  className,
  children,
}: {
  n: number;
  label: string;
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const eyebrow = `${String(n).padStart(2, "0")} — ${label}`;
  const id = `s${n}`;
  return (
    <section aria-labelledby={id} className={cn("py-16 sm:py-24", className)}>
      <div className={container}>
        {title ? (
          <>
            <Eyebrow>{eyebrow}</Eyebrow>
            <h2 id={id} className={cn(display, "mt-4 max-w-[20ch] text-4xl sm:text-6xl", lead)}>
              {title}
            </h2>
          </>
        ) : (
          <h2
            id={id}
            className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted"
          >
            {eyebrow}
          </h2>
        )}
        {children}
      </div>
    </section>
  );
}

export default async function Home() {
  const [rolesRes, companiesRes] = await Promise.allSettled([
    getRoles(PILOT_BRANCH.code),
    getTopEntities(PILOT_BRANCH.code, "company", 20),
  ]);
  const roles: RoleSummary[] = settled(rolesRes, []).slice(0, TOP_ROLES);
  const companies = settled(companiesRes, [])
    .filter((c) => c.people !== null && c.people >= K_MIN)
    .map((c) => c.name);
  const showMarquee = companies.length >= MIN_MARQUEE;

  // Sections number themselves, so a hidden one never leaves a gap.
  let n = 0;
  const next = () => ++n;

  return (
    <>
      <main className="min-w-0 overflow-x-clip">
        <div className={cn(container, "pt-12 sm:pt-20")}>
          <Eyebrow>JNNCE · CSE (DATA SCIENCE) · THE LEGACY LEDGER</Eyebrow>
          <h1 className={cn(display, "mt-6 break-words text-[clamp(2.75rem,6.8vw,5.75rem)]", lead)}>
            <span className="block">Learn from the seniors</span>{" "}
            <span className="block">
              who <span className="text-path text-[clamp(2.75rem,6.8vw,5.75rem)]">walked it.</span>
            </span>
          </h1>
          <p className="mt-8 max-w-[52ch] text-lg text-ink-muted">
            The real routes JNNCE CSE (Data Science) seniors took — electives, projects, internships and first
            roles — kept as an open ledger for the juniors coming after them.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button href="/twins" size="lg">
              Find your Path Twins
            </Button>
            <Button href="/roles" size="lg" variant="secondary">
              Explore roles
            </Button>
          </div>
          <PathLine d={HERO_PATH} viewBox="0 0 1200 270" className="-mb-10 mt-10 sm:-mb-20 sm:mt-14" />
        </div>

        <Section n={next()} label="What this is" className="pt-10 sm:pt-16">
          <RevealText text={MANIFESTO} className="mt-8 max-w-[26ch] sm:max-w-[24ch]" />
        </Section>

        <Section n={next()} label="How it works" title="Three ways to use the ledger.">
          <div className="relative mt-12 hidden sm:block">
            <PathLine d={STEPS_PATH} viewBox="0 0 1200 80" />
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                aria-hidden="true"
                className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-ink"
                style={{ left: `${(i * 100) / 3}%` }}
              />
            ))}
          </div>
          <ol className="mt-10 space-y-10 border-l-2 border-path pl-6 sm:mt-8 sm:grid sm:grid-cols-3 sm:space-y-0 sm:border-l-0 sm:pl-0">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative min-w-0 sm:pr-10">
                <span
                  aria-hidden="true"
                  className="absolute -left-[31px] top-1 size-2.5 rounded-[2px] bg-ink sm:hidden"
                />
                <FileLabel parts={[`Entry ${String(i + 1).padStart(2, "0")}`]} />
                <h3 className={cn(display, "mt-3 text-3xl", lead)}>{s.title}</h3>
                <p className="mt-3 max-w-[38ch] text-ink-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        {showMarquee && (
          <Section
            n={next()}
            label="Where seniors went"
            title="Names you'll find in their files."
            className="bg-paper-deep"
          >
            <p className="mt-4 max-w-[52ch] text-ink-muted">
              Every company here appears in the paths of at least {K_MIN} seniors.
            </p>
            <Marquee items={companies} label="Companies in seniors' files" className="mt-8" />
          </Section>
        )}

        {roles.length > 0 && (
          <Section n={next()} label="The roles" title="Where the paths lead.">
            <div className="mt-10">
              <RoleLedger roles={roles} />
            </div>
            <div className="mt-8">
              <Button href="/roles" variant="secondary">
                See every role
              </Button>
            </div>
          </Section>
        )}

        <Section n={next()} label="Our promise" title="Honest numbers. No exposed names.">
          <p className="mt-8 max-w-[44ch] text-xl font-medium text-ink">
            We only show patterns shared by at least 5 seniors. Names appear only for people who
            chose to be named.
          </p>
        </Section>
      </main>

      <footer className="border-t border-rule">
        <div
          className={cn(
            container,
            "flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between",
          )}
        >
          <FileLabel parts={["JNNCE Legacy", "Computer Science & Engineering", `Shown at k ≥ ${K_MIN}`]} />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <LiveMeta />
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink hover:underline"
            >
              Seniors: add your path
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
}
