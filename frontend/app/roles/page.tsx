import { RoleLedger } from "@/components/RoleLedger";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { getRoles } from "@/lib/session";

export default async function RolesPage() {
  const roles = await getRoles("CSE");
  return (
    <Page>
      <PageHeader
        eyebrow="The roles · CSE"
        title="Where did seniors end up?"
        description="Pick a role to see how seniors got there (CSE)."
      />

      {/* RIVER SLOT (Phase 3 Task 7): the semester → internship → role River goes
          here, between the header and the ledger. Not built yet — nothing is faked. */}

      <div className="mt-12">
        <RoleLedger roles={roles} />
      </div>
    </Page>
  );
}
