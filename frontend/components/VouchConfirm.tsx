"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FormError } from "@/components/ui/FormError";
import { ApiError, confirmVouch, errorMessage, previewVouch, type PersonPreview } from "@/lib/api";
import { branchLabel } from "@/lib/branches";

type State =
  | { kind: "loading" }
  | { kind: "ready"; person: PersonPreview }
  | { kind: "done"; person: PersonPreview }
  | { kind: "signedout" }
  | { kind: "invalid" };

const title =
  "break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-5xl";

export function VouchConfirm({ token }: { token: string }) {
  const [state, setState] = useState<State>(token ? { kind: "loading" } : { kind: "invalid" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    previewVouch(token).then(
      (person) => !cancelled && setState({ kind: "ready", person }),
      (e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) {
          sessionStorage.setItem("pendingVouch", token);
          setState({ kind: "signedout" });
        } else {
          sessionStorage.removeItem("pendingVouch");
          setState({ kind: "invalid" });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onConfirm(person: PersonPreview) {
    setBusy(true);
    setError(null);
    try {
      await confirmVouch(token);
      sessionStorage.removeItem("pendingVouch");
      setState({ kind: "done", person });
    } catch (e) {
      setError(errorMessage(e, "Couldn't record your vouch — try again."));
    } finally {
      setBusy(false);
    }
  }

  switch (state.kind) {
    case "loading":
      return (
        <p
          role="status"
          className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted"
        >
          Checking your link…
        </p>
      );
    case "invalid":
      return (
        <div className="min-w-0 space-y-4">
          <h1 className={title}>Link expired.</h1>
          <p role="alert" className="max-w-[55ch] text-ink-muted">
            This vouch link is invalid or has expired.
          </p>
          <Button href="/me">Go to your profile</Button>
        </div>
      );
    case "signedout":
      return (
        <div className="min-w-0 space-y-4">
          <Eyebrow>Vouch link · sign in first</Eyebrow>
          <h1 className={title}>Sign in to vouch.</h1>
          <p className="max-w-[55ch] text-ink-muted">
            Sign in, then reopen this link to vouch for your batchmate.
          </p>
          <Button href="/login">Sign in to continue</Button>
        </div>
      );
    case "done":
      return (
        <div className="min-w-0 space-y-4">
          <h1 className={title}>Vouch recorded.</h1>
          <p role="status" className="max-w-[55ch] break-words text-ink">
            {`Thanks — you vouched for ${state.person.display_name}.`}
          </p>
          <Button href="/me" variant="secondary">
            Back to your profile
          </Button>
        </div>
      );
    case "ready": {
      const p = state.person;
      return (
        <div className="min-w-0 space-y-6">
          <div className="space-y-4">
            <Eyebrow>Vouch link · one-time</Eyebrow>
            <h1
              className={title}
            >{`Vouch for ${p.display_name}, ${branchLabel(p.branch_code)} ${p.batch_year}?`}</h1>
            <p className="max-w-[55ch] text-ink-muted">
              Only vouch for someone you know studied in your branch.
            </p>
          </div>
          <FormError>{error}</FormError>
          <Button disabled={busy} onClick={() => onConfirm(p)} className="w-full sm:w-auto">
            Yes, I know them
          </Button>
        </div>
      );
    }
  }
}
