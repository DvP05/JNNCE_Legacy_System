"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { VerifyLink } from "@/components/VerifyLink";

function VerifyInner() {
  const token = useSearchParams().get("token") ?? "";
  return <VerifyLink token={token} />;
}

export default function VerifyPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <Suspense fallback={null}>
        <VerifyInner />
      </Suspense>
    </main>
  );
}
