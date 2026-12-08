"use client";

import { useEffect, useState } from "react";
import { VerifyLink } from "@/components/VerifyLink";
import { Page } from "@/components/ui/Page";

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
    <Page>
      <div className="max-w-xl">
        <VerifyInner />
      </div>
    </Page>
  );
}
