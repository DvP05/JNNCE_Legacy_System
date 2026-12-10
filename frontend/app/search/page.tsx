import type { Metadata } from "next";
import { SearchResults } from "@/components/SearchResults";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApiError, type SearchHit } from "@/lib/api";
import { MIN_QUERY } from "@/lib/search";
import { searchEntities } from "@/lib/session";
import { PILOT_BRANCH } from "@/lib/branches";

export const metadata: Metadata = { title: "Search · JNNCE Legacy" };

const MAX_QUERY = 60;

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim().slice(0, MAX_QUERY);

  let hits: SearchHit[] | null = null;
  if (q.length >= MIN_QUERY) {
    try {
      hits = await searchEntities(q);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 422)) throw e;
      hits = [];
    }
  }

  return (
    <Page className="space-y-12">
      <PageHeader
        eyebrow={hits ? `Search · ${PILOT_BRANCH.short} · ${hits.length} found` : `Search · ${PILOT_BRANCH.short}`}
        title={hits ? `Results for “${q}”` : "Search the archive"}
        description="Roles, courses, skills, companies and project areas that seniors share. A role opens its page; anything else opens its place in the Constellation."
      />

      <form action="/search" role="search" aria-label="Search the archive" className="flex max-w-2xl flex-wrap items-end gap-3">
        <Field
          type="search"
          name="q"
          label="Search the archive"
          defaultValue={q}
          minLength={MIN_QUERY}
          maxLength={MAX_QUERY}
          autoComplete="off"
          className="min-w-0 flex-1 basis-64"
        />
        <Button type="submit">Search</Button>
      </form>

      {hits ? (
        <SearchResults q={q} hits={hits} />
      ) : (
        q.length > 0 && <p className="text-ink-muted">Type at least {MIN_QUERY} characters.</p>
      )}
    </Page>
  );
}
