"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ApiError,
  confirmVouch,
  errorMessage,
  previewVouch,
  type PersonPreview,
} from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ready"; person: PersonPreview }
  | { kind: "done"; person: PersonPreview }
  | { kind: "signedout" }
  | { kind: "invalid" };

export function VouchConfirm({ token }: { token: string }) {
  const [state, setState] = useState<State>(
    token ? { kind: "loading" } : { kind: "invalid" },
  );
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
      return <p className="mt-6 text-muted-foreground">Checking your link…</p>;
    case "invalid":
      return (
        <p role="alert" className="mt-6">
          This vouch link is invalid or has expired.
        </p>
      );
    case "signedout":
      return (
        <div className="mt-6 space-y-3">
          <p>Sign in, then reopen this link to vouch for your batchmate.</p>
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-primary-foreground"
          >
            Sign in to continue
          </Link>
        </div>
      );
    case "done":
      return (
        <div className="mt-6 space-y-3">
          <p role="status">{`Thanks — you vouched for ${state.person.display_name}.`}</p>
          <Link href="/me" className="inline-block underline">
            Back to your profile
          </Link>
        </div>
      );
    case "ready": {
      const p = state.person;
      return (
        <div className="mt-6 space-y-4">
          <h1 className="break-words text-2xl font-bold">
            {`Vouch for ${p.display_name}, ${p.branch_code} ${p.batch_year}?`}
          </h1>
          <p className="text-sm text-muted-foreground">
            Only vouch for someone you know studied in your branch.
          </p>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(p)}
            className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60 sm:w-auto"
          >
            Yes, I know them
          </button>
        </div>
      );
    }
  }
}
