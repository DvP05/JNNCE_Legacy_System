"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ConsentFields,
  VisibilitySelect,
} from "@/components/ConsentFields";
import {
  ApiError,
  confirmClaim,
  errorMessage,
  previewClaim,
  type ClaimPreview,
  type Visibility,
} from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ready"; rec: ClaimPreview }
  | { kind: "signedout" }
  | { kind: "invalid" };

export function ClaimForm({ token }: { token: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>(
    token ? { kind: "loading" } : { kind: "invalid" },
  );
  const [visibility, setVisibility] = useState<Visibility>("aggregate_only");
  const [storage, setStorage] = useState(false);
  const [listing, setListing] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    previewClaim(token).then(
      (rec) => !cancelled && setState({ kind: "ready", rec }),
      (e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) {
          sessionStorage.setItem("pendingClaim", token);
          setState({ kind: "signedout" });
        } else {
          sessionStorage.removeItem("pendingClaim");
          setState({ kind: "invalid" });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  const canSubmit =
    storage && adult && (visibility !== "public_campus" || listing) && !busy;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await confirmClaim({
        token,
        consent_profile_storage: true,
        confirm_adult: true,
        visibility,
        consent_public_listing: listing,
      });
      sessionStorage.removeItem("pendingClaim");
      router.push("/me");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't claim this profile — try again."));
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "loading") {
    return <p className="mt-6 text-muted-foreground">Checking your link…</p>;
  }
  if (state.kind === "invalid") {
    return (
      <p role="alert" className="mt-6">
        This claim link is invalid or has expired.
      </p>
    );
  }
  if (state.kind === "signedout") {
    return (
      <div className="mt-6 space-y-3">
        <p>Sign in, then reopen this link to claim your profile.</p>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-primary-foreground"
        >
          Sign in to continue
        </Link>
      </div>
    );
  }
  const { rec } = state;
  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      <h1 className="text-2xl font-bold">Claim your profile</h1>
      <div className="rounded-md border p-3">
        <p className="break-words font-medium">{rec.display_name}</p>
        <p className="text-sm text-muted-foreground">
          {`${rec.branch_code} · batch of ${rec.batch_year} · ${rec.events} timeline ${
            rec.events === 1 ? "entry" : "entries"
          }`}
        </p>
      </div>
      <VisibilitySelect
        value={visibility}
        onChange={(v) => {
          setVisibility(v);
          if (v !== "public_campus") setListing(false);
        }}
      />
      <ConsentFields
        visibility={visibility}
        storage={storage}
        listing={listing}
        adult={adult}
        onStorage={setStorage}
        onListing={setListing}
        onAdult={setAdult}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!canSubmit}
        className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60 sm:w-auto"
      >
        Claim this profile
      </button>
    </form>
  );
}
