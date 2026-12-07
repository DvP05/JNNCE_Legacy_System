import Link from "next/link";
import { notFound } from "next/navigation";
import { ExplainerList } from "@/components/ExplainerList";
import { PatternList } from "@/components/PatternList";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { ApiError, type PathwayResult } from "@/lib/api";
import { getPathway } from "@/lib/session";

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

  let data: PathwayResult;
  try {
    data = await getPathway("CSE", roleKey, verifiedOnly);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }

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

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <header className="min-w-0">
        <Link href="/roles" className="text-sm text-muted-foreground">
          ← All roles
        </Link>
        <h1 className="mt-2 break-words text-2xl font-bold">{data.role_name}</h1>
        <p className="mt-1 text-muted-foreground">
          {data.cohort_size === null
            ? "Based on fewer than 5 seniors"
            : `Based on ${data.cohort_size} seniors`}
        </p>
        <Link
          href={toggleHref}
          aria-pressed={verifiedOnly}
          className={`mt-3 inline-block rounded-full border px-3 py-1 text-sm ${
            verifiedOnly ? "bg-primary text-primary-foreground" : ""
          }`}
        >
          Verified only
        </Link>
      </header>

      <ExplainerList
        roleName={data.role_name}
        items={(data.explainers ?? []).slice(0, 3)}
      />

      {data.suppressed ? (
        <SuppressedNotice cohortSize={data.cohort_size} kMin={5} />
      ) : (
        <>
          {hasEntry && (
            <section className="space-y-6">
              <h2 className="text-lg font-semibold">How they got in</h2>
              <PatternList title="Entry channels" rows={data.entry_channels} hidden={h.entry_channels ?? 0} as="h3" />
              <PatternList title="Company types" rows={data.company_segments} hidden={h.company_segments ?? 0} as="h3" />
              <PatternList
                title="Internships that became offers"
                rows={data.ppo_companies} hidden={h.ppo_companies ?? 0}
                as="h3"
              />
            </section>
          )}
          <PatternList title="Courses" rows={data.courses} hidden={h.courses ?? 0} />
          <PatternList title="Internships" rows={data.internships} hidden={h.internships ?? 0} />
          <PatternList title="Skills" rows={data.skills} hidden={h.skills ?? 0} />
          <PatternList title="Project domains" rows={data.project_domains} hidden={h.project_domains ?? 0} />

          {data.seniors.length > 0 && (
            <section>
              <h2 className="text-lg font-semibold">Seniors on this path</h2>
              <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.seniors.map((s) => (
                  <li key={s.person_id} className="min-w-0 rounded-lg border p-3">
                    <div className="break-words font-medium">{s.display_name}</div>
                    <div className="text-sm text-muted-foreground">
                      Batch {s.batch_year}
                    </div>
                    <div className="break-words text-sm">
                      {[s.current_title, s.company].filter(Boolean).join(" · ")}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
