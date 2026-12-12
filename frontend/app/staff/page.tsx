import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PilotStats } from "@/components/PilotStats";
import { StaffClaimLinks } from "@/components/StaffClaimLinks";
import { StaffClaimRequests } from "@/components/StaffClaimRequests";
import { StaffExplainers } from "@/components/StaffExplainers";
import { StaffImport } from "@/components/StaffImport";
import { StaffInvites } from "@/components/StaffInvites";
import { StaffLetters } from "@/components/StaffLetters";
import { StaffPeople } from "@/components/StaffPeople";
import { StaffProctorsLazy as StaffProctors } from "@/components/StaffProctorsLazy";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import type {
  ClaimRequest,
  InviteRow,
  PilotStats as PilotStatsData,
  ProctorSummary,
  StaffExplainer,
  StaffLetter,
  StaffPerson,
} from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-5 border-t border-rule pt-6">
      <div className="space-y-3">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2
          id={id}
          className="break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink"
        >
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

export default async function StaffPage() {
  const me = await getMe();
  if (!me || me.account.role !== "staff") notFound();
  const [people, explainers, stats, invites, claims, proctors, letters] = await Promise.all([
    serverFetch<StaffPerson[]>("/api/staff/people?state=pending"),
    serverFetch<StaffExplainer[]>("/api/staff/explainers?status=pending"),
    serverFetch<PilotStatsData>("/api/staff/pilot-stats"),
    serverFetch<InviteRow[]>("/api/staff/invites"),
    serverFetch<ClaimRequest[]>("/api/staff/claims?status=pending"),
    serverFetch<ProctorSummary[]>("/api/staff/proctors"),
    serverFetch<StaffLetter[]>("/api/staff/letters?status=pending"),
  ]);
  return (
    <Page>
      <div className="space-y-10">
        <PageHeader
          eyebrow="Staff only"
          title="Staff console"
          description="Verify profiles, review seniors' notes before they go public, and hand pre-loaded profiles to their owners."
        />
        <Section id="pilot-h" eyebrow="00 — Pilot" title="The pilot so far">
          <PilotStats stats={stats} />
        </Section>
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="min-w-0 space-y-12 lg:col-span-8">
            <Section id="people-h" eyebrow="01 — Verification" title="Profiles">
              <StaffPeople initial={people} />
            </Section>
            <Section id="explainers-h" eyebrow="02 — Review" title="Explainers awaiting review">
              <StaffExplainers initial={explainers} />
            </Section>
          </div>
          <div className="min-w-0 lg:col-span-4">
            <div className="lg:sticky lg:top-8">
              <Section id="claims-h" eyebrow="03 — Hand over" title="Claim links">
                <Card>
                  <StaffClaimLinks />
                </Card>
              </Section>
            </div>
          </div>
        </div>
        <Section id="import-h" eyebrow="04 — Import" title="Import graduates">
          <StaffImport />
        </Section>
        <Section id="invites-h" eyebrow="05 — Invites" title="Claim invites">
          <StaffInvites initial={invites} />
        </Section>
        <Section id="approvals-h" eyebrow="06 — Claims awaiting approval" title="Claims awaiting approval">
          <StaffClaimRequests initial={claims} />
        </Section>
        <Section id="proctors-h" eyebrow="07 — Proctors" title="Proctors">
          <StaffProctors proctors={proctors} />
        </Section>
        <Section id="letters-h" eyebrow="08 — Letters" title="Letters awaiting review">
          <StaffLetters initial={letters} />
        </Section>
      </div>
    </Page>
  );
}
