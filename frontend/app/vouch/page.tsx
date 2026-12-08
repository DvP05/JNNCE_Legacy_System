"use client";

import { VouchConfirm } from "@/components/VouchConfirm";
import { Page } from "@/components/ui/Page";
import { useFragmentToken } from "@/lib/useFragmentToken";

// The token travels in the URL fragment so it never reaches server logs or Referer headers.
export default function VouchPage() {
  const token = useFragmentToken();
  return (
    <Page>
      <div className="max-w-xl">{token !== null && <VouchConfirm token={token} />}</div>
    </Page>
  );
}
