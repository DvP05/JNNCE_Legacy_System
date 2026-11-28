"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { previewLink, verifyLink } from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ready"; email: string }
  | { kind: "invalid" };

// Only same-site absolute paths; anything else (//host, scheme:, backslashes) goes home.
function safeRedirect(target: string): string {
  return /^\/(?!\/)/.test(target) && !target.includes("\\") ? target : "/";
}

export function VerifyLink({ token }: { token: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>(
    token ? { kind: "loading" } : { kind: "invalid" },
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    previewLink(token).then(
      (r) => !cancelled && setState({ kind: "ready", email: r.email_masked }),
      () => !cancelled && setState({ kind: "invalid" }),
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onContinue() {
    setBusy(true);
    try {
      const { redirect } = await verifyLink(token);
      router.replace(safeRedirect(redirect));
      router.refresh();
    } catch {
      setState({ kind: "invalid" });
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "loading") {
    return <p className="mt-6 text-muted-foreground">Checking your link…</p>;
  }
  if (state.kind === "invalid") {
    return (
      <div className="mt-6 space-y-3">
        <p role="alert">This sign-in link is invalid or has expired.</p>
        <Link href="/login" className="inline-block underline">
          Request a new link
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-3">
      <h1 className="text-2xl font-bold">Finish signing in</h1>
      <button
        type="button"
        onClick={onContinue}
        disabled={busy}
        className="max-w-full break-all rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
      >
        {`Continue as ${state.email}`}
      </button>
    </div>
  );
}
