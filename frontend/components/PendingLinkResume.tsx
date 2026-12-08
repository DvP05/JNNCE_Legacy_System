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
          className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-ink bg-card px-4 py-3 font-medium text-ink underline-offset-4 transition-colors duration-150 hover:bg-paper-deep hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        >
          <span className="min-w-0 break-words">{`You have a ${kind} link waiting — continue`}</span>
          <span aria-hidden="true">→</span>
        </Link>
      ))}
    </div>
  );
}
