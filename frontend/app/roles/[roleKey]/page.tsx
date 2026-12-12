import Link from "next/link";
import { notFound } from "next/navigation";
import { ExplainerList } from "@/components/ExplainerList";
import { Letters } from "@/components/Letters";
import { PatternList } from "@/components/PatternList";
import { River } from "@/components/River";
import { SetTargetButton } from "@/components/SetTargetButton";
import { fileNumber } from "@/components/RoleLedger";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import { Page } from "@/components/ui/Page";
import { Stat } from "@/components/ui/Stat";
import {
  ApiError,
  type GapRadarResult,
  type Me,
  type PathwayResult,
  type ReaderLetters,
  type RiverResult,
  type RoleSummary,
} from "@/lib/api";
import { getMe, getPathway, getRiver, getRoles, serverFetch } from "@/lib/session";
import { PILOT_BRANCH } from "@/lib/branches";

const sectionTitle =
  "break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink sm:text-4xl";

export default async function RolePathwayPage({
  params,
  searchParams,
}: {
  params: Promise<{ roleKey: string }>;
  searchParams: Promise<{ verified?: string }>;
}) {
  const { roleKey } = await params;
  const { verified } = await searchParams;
  const verifiedOnly = verified === "1";

  // The roles list only supplies the file number; the page still works without it.
  const rolesPromise = getRoles(PILOT_BRANCH.code).catch((): RoleSummary[] => []);
  // Same for the branch River (this role highlighted); it is omitted if it fails.
  const riverPromise = getRiver(PILOT_BRANCH.code, roleKey).catch((): RiverResult | null => null);
  // "Set as my target" is for signed-in current students; any failure just hides it.
  const mePromise = getMe().catch((): Me | null => null);
  let data: PathwayResult;
  try {
    data = await getPathway(PILOT_BRANCH.code, roleKey, verifiedOnly);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const index = (await rolesPromise).findIndex((r) => r.key === roleKey);
  // Per viewer (the API reads the session cookie), so serverFetch forwards it and never caches.
  const letters = await serverFetch<ReaderLetters>(`/api/roles/${encodeURIComponent(roleKey)}/letters`).catch(
    (): ReaderLetters | null => null,
  );
  const river = await riverPromise;
  const me = await mePromise;
  const student = !data.suppressed && me?.person && me.is_student ? me : null;
  const myTarget = student
    ? await serverFetch<GapRadarResult>("/api/me/path")
        .then((r) => r.target_role_key)
        .catch(() => null)
    : null;

  const toggleHref = verifiedOnly
    ? `/roles/${roleKey}`
    : `/roles/${roleKey}?verified=1`;
  const h = data.hidden_rows ?? {};
  const hasEntry =
    data.entry_channels.length > 0 ||
    data.company_segments.length > 0 ||
    data.ppo_companies.length > 0 ||
    (h.entry_channels ?? 0) > 0 ||
    (h.company_segments ?? 0) > 0 ||
    (h.ppo_companies ?? 0) > 0;

  const n = data.cohort_size;
  const fileParts = [
    ...(index >= 0 ? [`File ${fileNumber(index)}`] : []),
    data.role_name,
    `N=${n === null ? "<5" : n}`,
  ];

  return (
    <Page className="space-y-16">
      <header className="min-w-0 space-y-6">
        <Link
          href="/roles"
          className="-ml-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink motion-reduce:transition-none"
        >
          ← All roles
        </Link>
        <div className="grid gap-8 border-b border-rule pb-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0 space-y-4">
            <FileLabel parts={fileParts} />
            <h1 className="break-words font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-7xl">
              {data.role_name}
            </h1>
          </div>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-6">
            <Stat
              value={n === null ? "<5" : n}
              label={n === null ? "Based on fewer than 5 seniors" : `Based on ${n} seniors`}
            />
            {/* A link that toggles the filter: aria-pressed isn't allowed on links, so the state is spoken. */}
            <Link
              href={toggleHref}
              className={buttonClasses({ variant: verifiedOnly ? "primary" : "secondary" })}
            >
              Verified only
              <span className="sr-only">{verifiedOnly ? ": on" : ": off"}</span>
            </Link>
            {student && (
              <SetTargetButton
                roleKey={roleKey}
                isTarget={myTarget === roleKey}
                pending={student.claim_pending}
              />
            )}
          </div>
        </div>
      </header>

      <ExplainerList
        roleName={data.role_name}
        items={(data.explainers ?? []).slice(0, 3)}
      />

      {letters && <Letters data={letters} />}

      {data.suppressed ? (
        <SuppressedNotice cohortSize={data.cohort_size} kMin={5} />
      ) : (
        <>
          {hasEntry && (
            <section className="min-w-0 space-y-6">
              <h2 className={sectionTitle}>How they got in</h2>
              <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
                <PatternList title="Entry channels" rows={data.entry_channels} hidden={h.entry_channels ?? 0} as="h3" />
                <PatternList title="Company types" rows={data.company_segments} hidden={h.company_segments ?? 0} as="h3" />
                <PatternList
                  title="Internships that became offers"
                  rows={data.ppo_companies}
                  hidden={h.ppo_companies ?? 0}
                  as="h3"
                />
              </div>
            </section>
          )}

          <section className="min-w-0 space-y-6">
            <h2 className={sectionTitle}>What they shared</h2>
            <div className="grid items-start gap-4 md:grid-cols-2">
              <PatternList title="Courses" rows={data.courses} hidden={h.courses ?? 0} as="h3" />
              <PatternList title="Internships" rows={data.internships} hidden={h.internships ?? 0} as="h3" />
              <PatternList title="Skills" rows={data.skills} hidden={h.skills ?? 0} as="h3" />
              <PatternList title="Project domains" rows={data.project_domains} hidden={h.project_domains ?? 0} as="h3" />
            </div>
          </section>

          {data.seniors.length > 0 && (
            <section className="min-w-0 space-y-6">
              <h2 className={sectionTitle}>Seniors on this path</h2>
              <p className="max-w-[60ch] text-ink-muted">Only seniors who chose to be named are listed.</p>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.seniors.map((s) => (
                  <Card as="li" key={s.person_id} label={<FileLabel parts={[`Batch ${s.batch_year}`]} />}>
                    <p className="break-words font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em]">
                      {s.display_name}
                    </p>
                    {(s.current_title || s.company) && (
                      <p className="mt-2 break-words text-sm text-ink-muted">
                        {[s.current_title, s.company].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </Card>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {river && (
        <section className="min-w-0 space-y-6">
          <div className="min-w-0 space-y-4">
            <h2 className={sectionTitle}>Where this path sits in the river</h2>
            <p className="max-w-[60ch] text-ink-muted">
              {`How ${PILOT_BRANCH.short} seniors' paths flowed from first project to first outcome.`}
              {river.nodes.some((x) => x.role_key === roleKey) && ` Flows into ${data.role_name} are marked.`}
            </p>
          </div>
          <River data={river} roleName={data.role_name} />
        </section>
      )}
    </Page>
  );
}
