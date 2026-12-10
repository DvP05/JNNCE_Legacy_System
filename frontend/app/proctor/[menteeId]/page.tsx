import { notFound, redirect } from "next/navigation";
import { ProctorMenteeDetail } from "@/components/ProctorMenteeDetail";
import { Page } from "@/components/ui/Page";
import { ApiError, type MenteeDetail } from "@/lib/api";
import { getMe, serverFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ProctorMenteePage({
  params,
  searchParams,
}: {
  params: Promise<{ menteeId: string }>;
  searchParams: Promise<{ shared?: string }>;
}) {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!me.is_proctor) notFound();
  const { menteeId } = await params;
  if (!/^\d{1,9}$/.test(menteeId)) notFound();
  let detail: MenteeDetail;
  try {
    detail = await serverFetch<MenteeDetail>(`/api/proctor/mentees/${menteeId}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  // The list showed them sharing: a hidden answer now means they just stopped.
  const expectShared = (await searchParams).shared === "1";
  return (
    <Page>
      <ProctorMenteeDetail initial={detail} mode="proctor" expectShared={expectShared} />
    </Page>
  );
}
