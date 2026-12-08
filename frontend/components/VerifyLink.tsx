"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { previewLink, verifyLink } from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ready"; email: string }
  | { kind: "invalid" };

// Only same-site absolute paths; anything else (//host, scheme:, backslashes) goes home.
function safeRedirect(target: string): string {
  return /^\/(?!\/)/.test(target) && !target.includes("\\") ? target : "/";
}

const title = "font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-5xl";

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
    return (
      <p role="status" className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
        Checking your link…
      </p>
    );
  }
  if (state.kind === "invalid") {
    return (
      <div className="min-w-0 space-y-4">
        <h1 className={title}>Link expired.</h1>
        <p role="alert" className="max-w-[55ch] text-ink-muted">
          This sign-in link is invalid or has expired.
        </p>
        <Button href="/login">Request a new link</Button>
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-4">
        <Eyebrow>One-time link · not yet used</Eyebrow>
        <h1 className={title}>Finish signing in</h1>
        <p className="max-w-[55ch] text-ink-muted">
          Continue to sign in on this device. The link stops working once you do.
        </p>
      </div>
      <Button onClick={onContinue} disabled={busy} className="max-w-full break-all">
        {`Continue as ${state.email}`}
      </Button>
    </div>
  );
}
