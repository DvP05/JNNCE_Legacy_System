import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConstellationLoader } from "@/components/ConstellationLoader";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApiError, type ConstellationResult } from "@/lib/api";
import { getConstellation } from "@/lib/session";
import { PILOT_BRANCH } from "@/lib/branches";

export const metadata: Metadata = { title: "Legacy Constellation · JNNCE Legacy" };

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  let data: ConstellationResult;
  try {
    data = await getConstellation(PILOT_BRANCH.code);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }

  return (
    <Page className="space-y-10">
      <PageHeader
        eyebrow={`Explore · ${PILOT_BRANCH.short}`}
        title="Legacy Constellation"
        description="Every role, course, skill, company and project area that at least 5 seniors share, and how they connect: a line joins two when at least 5 seniors had both. Pick one to see what its seniors also had."
      />
      <ConstellationLoader data={data} initialMode={view === "list" ? "list" : undefined} />
    </Page>
  );
}
