"use client";

import { VouchConfirm } from "@/components/VouchConfirm";
import { useFragmentToken } from "@/lib/useFragmentToken";

// The token travels in the URL fragment so it never reaches server logs or Referer headers.
export default function Page() {
  const token = useFragmentToken();
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      {token !== null && <VouchConfirm token={token} />}
    </main>
  );
}
