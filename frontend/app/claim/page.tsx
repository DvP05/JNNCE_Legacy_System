"use client";

import { ClaimForm } from "@/components/ClaimForm";
import { Page } from "@/components/ui/Page";
import { useFragmentToken } from "@/lib/useFragmentToken";

// The token travels in the URL fragment so it never reaches server logs or Referer headers.
export default function ClaimPage() {
  const token = useFragmentToken();
  return (
    <Page>
      <div className="max-w-xl">{token !== null && <ClaimForm token={token} />}</div>
    </Page>
  );
}
