import { notFound, redirect } from "next/navigation";
import { ProctorMentees } from "@/components/ProctorMentees";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import type { MenteeRow } from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ProctorPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!me.is_proctor) notFound();
  const rows = await serverFetch<MenteeRow[]>("/api/proctor/mentees");
  return (
    <Page>
      <div className="space-y-10">
        <PageHeader
          eyebrow="Proctor"
          title="Your mentees"
          description="What each student is aiming for, what seniors who got there had that they don't yet, and how far their plan has come. Students choose whether to share; the rest show only their name and batch."
        />
        <ProctorMentees initial={rows} />
      </div>
    </Page>
  );
}
