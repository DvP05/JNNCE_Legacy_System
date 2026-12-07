import { notFound } from "next/navigation";
import { StaffClaimLinks } from "@/components/StaffClaimLinks";
import { StaffExplainers } from "@/components/StaffExplainers";
import { StaffPeople } from "@/components/StaffPeople";
import type { StaffExplainer, StaffPerson } from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const me = await getMe();
  if (!me || me.account.role !== "staff") notFound();
  const [people, explainers] = await Promise.all([
    serverFetch<StaffPerson[]>("/api/staff/people?state=pending"),
    serverFetch<StaffExplainer[]>("/api/staff/explainers?status=pending"),
  ]);
  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <h1 className="text-2xl font-bold">Staff console</h1>
      <section aria-labelledby="people-h" className="space-y-3">
        <h2 id="people-h" className="text-lg font-semibold">
          Profiles
        </h2>
        <StaffPeople initial={people} />
      </section>
      <section aria-labelledby="explainers-h" className="space-y-3">
        <h2 id="explainers-h" className="text-lg font-semibold">
          Explainers awaiting review
        </h2>
        <StaffExplainers initial={explainers} />
      </section>
      <section aria-labelledby="claims-h" className="space-y-3">
        <h2 id="claims-h" className="text-lg font-semibold">
          Claim links
        </h2>
        <StaffClaimLinks />
      </section>
    </main>
  );
}
