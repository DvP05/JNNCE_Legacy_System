"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ConsentFields, VisibilitySelect } from "@/components/ConsentFields";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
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

const title =
  "break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-5xl";

export function ClaimForm({ token }: { token: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>(token ? { kind: "loading" } : { kind: "invalid" });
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

  const canSubmit = storage && adult && (visibility !== "public_campus" || listing) && !busy;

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
    return (
      <p
        role="status"
        className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted"
      >
        Checking your link…
      </p>
    );
  }
  if (state.kind === "invalid") {
    return (
      <div className="min-w-0 space-y-4">
        <h1 className={title}>Link expired.</h1>
        <p role="alert" className="max-w-[55ch] text-ink-muted">
          This claim link is invalid or has expired.
        </p>
        <Button href="/me">Go to your profile</Button>
      </div>
    );
  }
  if (state.kind === "signedout") {
    return (
      <div className="min-w-0 space-y-4">
        <Eyebrow>Claim link · sign in first</Eyebrow>
        <h1 className={title}>Sign in to claim.</h1>
        <p className="max-w-[55ch] text-ink-muted">
          Sign in, then reopen this link to claim your profile.
        </p>
        <Button href="/login">Sign in to continue</Button>
      </div>
    );
  }
  const { rec } = state;
  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-4">
        <Eyebrow>Claim link · one-time</Eyebrow>
        <h1 className={title}>Claim your profile</h1>
        <p className="max-w-[55ch] text-ink-muted">
          The department pre-loaded this profile. Claiming it makes it yours to edit, hide or
          delete.
        </p>
      </div>
      <Card label={<FileLabel parts={["Profile on file"]} />}>
        <p className="break-words font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          {rec.display_name}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          {`${rec.branch_code} · batch of ${rec.batch_year} · ${rec.events} timeline ${
            rec.events === 1 ? "entry" : "entries"
          }`}
        </p>
      </Card>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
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
        <FormError>{error}</FormError>
        <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
          Claim this profile
        </Button>
      </form>
    </div>
  );
}
