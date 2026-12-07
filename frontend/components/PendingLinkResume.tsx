"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const KEYS = { vouch: "pendingVouch", claim: "pendingClaim" } as const;
type Kind = keyof typeof KEYS;

// Banner on /me: a vouch/claim link the user opened while signed out. The token only
// ever goes back into a URL fragment, never a query string.
export function PendingLinkResume() {
  const [pending, setPending] = useState<Partial<Record<Kind, string>>>({});

  useEffect(() => {
    const found: Partial<Record<Kind, string>> = {};
    for (const kind of Object.keys(KEYS) as Kind[]) {
      const t = sessionStorage.getItem(KEYS[kind]);
      if (t) found[kind] = t;
    }
    setPending(found);
  }, []);

  const kinds = (Object.keys(KEYS) as Kind[]).filter((k) => pending[k]);
  if (kinds.length === 0) return null;
  return (
    <div className="space-y-2">
      {kinds.map((kind) => (
        <Link
          key={kind}
          href={`/${kind}#token=${encodeURIComponent(pending[kind]!)}`}
          onClick={() => sessionStorage.removeItem(KEYS[kind])}
          className="block rounded-md border border-primary p-3 underline"
        >
          {`You have a ${kind} link waiting — continue`}
        </Link>
      ))}
    </div>
  );
}
