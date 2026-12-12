import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ClaimPendingNotice } from "@/components/ClaimPendingNotice";
import { DangerZone } from "@/components/DangerZone";
import { ExplainerForm } from "@/components/ExplainerForm";
import { ME_SECTIONS, MeSectionNav, type MeSectionId } from "@/components/MeSectionNav";
import { MyPathLazy as MyPath } from "@/components/MyPathLazy";
import { PendingLinkResume } from "@/components/PendingLinkResume";
import { ProfileForm, VisibilitySwitch } from "@/components/ProfileForm";
import { TimelineEditor } from "@/components/TimelineEditor";
import { TrustStatus } from "@/components/TrustStatus";
import { YourCard } from "@/components/YourCard";
import { YourLetters } from "@/components/YourLetters";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import type {
  EventOut,
  GapRadarResult,
  MyCardOut,
  MyExplainer,
  MyLetter,
  RoadmapStep,
  RoleOption,
  ReaderLetters,
  ShareState,
  TrustOut,
  VouchGiven,
} from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";
import { branchLabel } from "@/lib/branches";
import { showCardSection } from "@/lib/card";

export const dynamic = "force-dynamic";

/** One ledger section: numbered mono eyebrow + display h2; anchor target for the section nav. */
function Section({
  id,
  n,
  title,
  children,
}: {
  id: MeSectionId;
  n: number;
  title: string;
  children: ReactNode;
}) {
  const label = ME_SECTIONS.find((s) => s.id === id)!.label;
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className="min-w-0 scroll-mt-20 space-y-5 border-t border-rule pt-6 lg:scroll-mt-8"
    >
      <div className="space-y-3">
        <Eyebrow>{`${String(n).padStart(2, "0")} — ${label}`}</Eyebrow>
        <h2
          id={`${id}-h`}
          className="break-words font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink sm:text-4xl"
        >
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

export default async function MePage() {
  const me = await getMe();
  if (!me) redirect("/login");
  const person = me.person;
  const pending = person !== null && me.claim_pending;
  const [events, trust, given, roles, mine] = person
    ? await Promise.all([
        serverFetch<EventOut[]>("/api/me/events"),
        serverFetch<TrustOut>("/api/me/trust"),
        serverFetch<VouchGiven[]>("/api/me/vouches-given"),
        serverFetch<RoleOption[]>("/api/me/explainer-roles"),
        serverFetch<MyExplainer[]>("/api/me/explainers"),
      ])
    : [[], null, [], [], []];
  // My path is for current students only (the API answers 403 to anyone else).
  const path =
    person && me.is_student
      ? await Promise.all([
          serverFetch<GapRadarResult>("/api/me/path"),
          serverFetch<RoadmapStep[]>("/api/me/roadmap"),
          serverFetch<ShareState>("/api/me/share"),
        ])
      : null;

  // The card is for alumni; a current student's "not an alumnus" answer hides the section.
  const card = person
    ? await serverFetch<MyCardOut>("/api/me/card").catch((): MyCardOut | null => null)
    : null;
  const showCard = showCardSection(card);

  // Letters: alumni write them (the API lists no roles to anyone else); students read their target's.
  const [letterRoles, myLetters] = person
    ? await Promise.all([
        serverFetch<RoleOption[]>("/api/me/letters/roles").catch((): RoleOption[] => []),
        serverFetch<MyLetter[]>("/api/me/letters").catch((): MyLetter[] => []),
      ])
    : [[], []];
  const showLetters = letterRoles.length > 0 || myLetters.length > 0;
  const targetKey = path?.[0].target_role_key ?? null;
  const targetLetters = targetKey
    ? await serverFetch<ReaderLetters>(`/api/roles/${encodeURIComponent(targetKey)}/letters`).catch(
        (): ReaderLetters | null => null,
      )
    : null;

  const showExplainers = roles.length > 0 || mine.length > 0;
  const present: MeSectionId[] = person
    ? [
        "profile",
        ...(path ? (["path"] as const) : []),
        "timeline",
        ...(trust ? (["trust"] as const) : []),
        ...(showExplainers ? (["explainers"] as const) : []),
        ...(showLetters ? (["letters"] as const) : []),
        ...(showCard ? (["card"] as const) : []),
        "data",
      ]
    : ["profile", "data"];
  const nav = ME_SECTIONS.filter((s) => present.includes(s.id));
  const n = (id: MeSectionId) => present.indexOf(id) + 1;

  const data = (
    <Section id="data" n={n("data")} title="Your data">
      <DangerZone email={me.account.email} />
    </Section>
  );

  return (
    <Page>
      <div className="space-y-10">
        <PendingLinkResume />
        {person ? (
          <PageHeader
            eyebrow={`Your file · ${branchLabel(person.branch_code)} · Batch of ${person.batch_year}`}
            title={person.display_name}
          />
        ) : (
          <PageHeader
            eyebrow="Your file · not started"
            title="Create your profile"
            description="Share your path so juniors can learn from it. You choose what is visible, and you can delete everything at any time."
          />
        )}

        {pending && <ClaimPendingNotice />}

        <div className="grid gap-8 lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-12">
          <MeSectionNav sections={nav} />
          <div className="min-w-0 max-w-3xl space-y-14">
            {person ? (
              <>
                <Section id="profile" n={n("profile")} title="Visibility">
                  <VisibilitySwitch visibility={person.visibility} pending={pending} />
                </Section>
                {path && (
                  <Section id="path" n={n("path")} title="Where you're heading">
                    <MyPath
                      radar={path[0]}
                      steps={path[1]}
                      share={path[2]}
                      letters={targetLetters}
                      pending={pending}
                    />
                  </Section>
                )}
                <Section id="timeline" n={n("timeline")} title="Your timeline">
                  <TimelineEditor events={events} pending={pending} />
                </Section>
                {trust && (
                  <Section id="trust" n={n("trust")} title="Verification">
                    <TrustStatus trust={trust} given={given} />
                  </Section>
                )}
                {showExplainers && (
                  <Section id="explainers" n={n("explainers")} title="Describe a day in your role">
                    <ExplainerForm
                      roles={roles}
                      mine={mine}
                      batchYear={person.batch_year}
                      pending={pending}
                    />
                  </Section>
                )}
                {showLetters && (
                  <Section id="letters" n={n("letters")} title="Leave a letter for juniors">
                    <YourLetters
                      roles={letterRoles}
                      mine={myLetters}
                      batchYear={person.batch_year}
                      pending={pending}
                    />
                  </Section>
                )}
                {showCard && card && (
                  <Section id="card" n={n("card")} title="Share your first step">
                    <YourCard initial={card} pending={pending} />
                  </Section>
                )}
                {data}
              </>
            ) : (
              <>
                <Section id="profile" n={n("profile")} title="Your details">
                  <Card>
                    <ProfileForm />
                  </Card>
                </Section>
                {data}
              </>
            )}
          </div>
        </div>
      </div>
    </Page>
  );
}
