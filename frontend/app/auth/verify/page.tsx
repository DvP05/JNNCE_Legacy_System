"use client";

import { useEffect, useState } from "react";
import { VerifyLink } from "@/components/VerifyLink";

// The token travels in the URL fragment so it never reaches server logs or Referer headers.
function VerifyInner() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setToken(params.get("token") ?? "");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (token === null) return null;
  return <VerifyLink token={token} />;
}

export default function VerifyPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <VerifyInner />
    </main>
  );
}
