import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import type { SearchHit, SearchKind } from "@/lib/api";
import { KIND_BG, KIND_PLURAL, KINDS } from "@/lib/kinds";
import { hitHref, peopleLabel } from "@/lib/search";
import { cn } from "@/lib/utils";

/**
 * /search results: one section per kind (roles, courses, skills, companies,
 * project areas), API order inside each. Roles open their page; the rest open
 * their node in the Constellation. Only the API's safe vocabulary is listed.
 */
export function SearchResults({ q, hits }: { q: string; hits: SearchHit[] }) {
  if (hits.length === 0) {
    return (
      <EmptyState
        title={`Nothing matches “${q}”.`}
        body="Search covers roles, courses, skills, companies and project areas that seniors share. Try a shorter word, or start from the roles."
        action={{ label: "Browse roles", href: "/roles" }}
      />
    );
  }

  const groups = KINDS.map((k) => [k, hits.filter((h) => h.kind === k)] as const).filter(([, hs]) => hs.length > 0);

  return (
    <div className="min-w-0 space-y-12">
      {groups.map(([kind, hs]) => (
        <SearchGroup key={kind} kind={kind} hits={hs} />
      ))}
    </div>
  );
}

function SearchGroup({ kind, hits }: { kind: SearchKind; hits: readonly SearchHit[] }) {
  const headingId = `search-${kind}`;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4">
      <h2
        id={headingId}
        className="flex items-center gap-3 font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink"
      >
        <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-[2px]", KIND_BG[kind])} />
        {KIND_PLURAL[kind]}
      </h2>
      <ul className="divide-y divide-rule border-y border-rule">
        {hits.map((h) => (
          <li key={h.key}>
            <Link
              href={hitHref(h)}
              className={cn(
                "-mx-2 flex min-h-14 items-center justify-between gap-4 rounded-md px-2 py-3 text-ink",
                "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              )}
            >
              <span className="min-w-0 break-words text-lg font-medium">{h.name}</span>
              <span className="shrink-0 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
                {peopleLabel(h.people)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
