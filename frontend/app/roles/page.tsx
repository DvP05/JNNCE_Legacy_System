import { River } from "@/components/River";
import { RoleLedger } from "@/components/RoleLedger";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import type { RiverResult } from "@/lib/api";
import { getRiver, getRoles } from "@/lib/session";
import { PILOT_BRANCH } from "@/lib/branches";

export default async function RolesPage() {
  // The River is supplementary: if it fails, the roles list still renders.
  const riverPromise = getRiver(PILOT_BRANCH.code).catch((): RiverResult | null => null);
  const roles = await getRoles(PILOT_BRANCH.code);
  const river = await riverPromise;
  return (
    <Page>
      <PageHeader
        eyebrow={`The roles · ${PILOT_BRANCH.short}`}
        title="Where did seniors end up?"
        description={`Pick a role to see how seniors got there (${PILOT_BRANCH.short}).`}
      />

      <div className="mt-12">
        <RoleLedger roles={roles} />
      </div>

      {river && (
        <section aria-labelledby="river-title" className="mt-20 min-w-0 space-y-6">
          <div className="min-w-0 space-y-4">
            <Eyebrow>The river · first project → first internship → first outcome</Eyebrow>
            <h2
              id="river-title"
              className="break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink sm:text-5xl"
            >
              How seniors&apos; paths flowed
            </h2>
            <p className="max-w-[60ch] text-ink-muted">
              Each band is a group of at least 5 seniors. Smaller choices are grouped as “Other”.
            </p>
          </div>
          <River data={river} />
        </section>
      )}
    </Page>
  );
}
