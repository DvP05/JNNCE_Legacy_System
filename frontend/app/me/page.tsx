import { redirect } from "next/navigation";
import { DangerZone } from "@/components/DangerZone";
import { ExplainerForm } from "@/components/ExplainerForm";
import { PendingLinkResume } from "@/components/PendingLinkResume";
import { ProfileForm, VisibilitySwitch } from "@/components/ProfileForm";
import { TimelineEditor } from "@/components/TimelineEditor";
import { TrustStatus } from "@/components/TrustStatus";
import type {
  EventOut,
  MyExplainer,
  RoleOption,
  TrustOut,
  VouchGiven,
} from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function MePage() {
  const me = await getMe();
  if (!me) redirect("/login");
  const person = me.person;
  const [events, trust, given, roles, mine] = person
    ? await Promise.all([
        serverFetch<EventOut[]>("/api/me/events"),
        serverFetch<TrustOut>("/api/me/trust"),
        serverFetch<VouchGiven[]>("/api/me/vouches-given"),
        serverFetch<RoleOption[]>("/api/me/explainer-roles"),
        serverFetch<MyExplainer[]>("/api/me/explainers"),
      ])
    : [[], null, [], [], []];

  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-8">
      <PendingLinkResume />
      {person ? (
        <>
          <header>
            <h1 className="break-words text-2xl font-bold">{person.display_name}</h1>
            <p className="text-sm text-muted-foreground">
              {`${person.branch_code} · batch of ${person.batch_year}`}
            </p>
          </header>
          <section aria-labelledby="visibility-h" className="space-y-2">
            <h2 id="visibility-h" className="text-lg font-semibold">
              Visibility
            </h2>
            <VisibilitySwitch visibility={person.visibility} />
          </section>
          {trust && <TrustStatus trust={trust} given={given} />}
          <section aria-labelledby="timeline-h" className="space-y-3">
            <h2 id="timeline-h" className="text-lg font-semibold">
              Your timeline
            </h2>
            <TimelineEditor events={events} />
          </section>
          {(roles.length > 0 || mine.length > 0) && (
            <section aria-labelledby="explainer-h" className="space-y-3">
              <h2 id="explainer-h" className="text-lg font-semibold">
                Describe a day in your role
              </h2>
              <ExplainerForm
                roles={roles}
                mine={mine}
                batchYear={person.batch_year}
              />
            </section>
          )}
          <section aria-labelledby="data-h" className="space-y-3">
            <h2 id="data-h" className="text-lg font-semibold">
              Your data
            </h2>
            <DangerZone email={me.account.email} />
          </section>
        </>
      ) : (
        <>
          <header>
            <h1 className="text-2xl font-bold">Create your profile</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Share your path so juniors can learn from it. You choose what is
              visible, and you can delete everything at any time.
            </p>
          </header>
          <ProfileForm />
          <section aria-labelledby="data-h" className="space-y-3">
            <h2 id="data-h" className="text-lg font-semibold">
              Your data
            </h2>
            <DangerZone email={me.account.email} />
          </section>
        </>
      )}
    </main>
  );
}
