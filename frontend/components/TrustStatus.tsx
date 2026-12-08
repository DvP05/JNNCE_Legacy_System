"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import {
  createVouchLink,
  errorMessage,
  ApiError,
  withdrawVouch,
  type TrustOut,
  type TrustVia,
  type VouchGiven,
} from "@/lib/api";

const VIA_TEXT: Record<TrustVia, string> = {
  seed: "pre-loaded by the department",
  import: "pre-loaded by the department",
  staff: "staff verification",
  vouch: "a batchmate's vouch",
};

function VouchLink() {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function onCreate() {
    setBusy(true);
    setError(null);
    try {
      setUrl((await createVouchLink()).url);
      setCopied(false);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? "You already have 3 open links — use one of those first."
          : errorMessage(e, "Couldn't create a link — try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onCopy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      (document.getElementById("vouch-url") as HTMLInputElement | null)?.select();
    }
  }

  return (
    <div className="space-y-4">
      <Button onClick={onCreate} disabled={busy} className="w-full sm:w-auto">
        Create a vouch link
      </Button>
      <FormError>{error}</FormError>
      {url && (
        <div className="space-y-3">
          <Field
            id="vouch-url"
            label="Vouch link"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            hint="The link works once and expires in 7 days."
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={onCopy}>
              Copy link
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                "Please vouch for my JNNCE Legacy profile: " + url,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: "secondary" })}
            >
              Share on WhatsApp
            </a>
            {copied && (
              <span role="status" className="text-sm font-medium text-ink">
                Copied
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Verification state, the vouch-link ask, and vouches this person has given. */
export function TrustStatus({ trust, given }: { trust: TrustOut; given: VouchGiven[] }) {
  const router = useRouter();
  const [list, setList] = useState(given);
  const [error, setError] = useState<string | null>(null);

  async function onWithdraw(id: number) {
    setError(null);
    try {
      await withdrawVouch(id);
      setList((l) => l.filter((v) => v.vouch_id !== id));
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "Couldn't withdraw — try again."));
    }
  }

  return (
    <div className="space-y-6">
      {trust.counted ? (
        <div className="space-y-3">
          <Badge tone="success">Counted</Badge>
          <p className="max-w-[60ch] text-ink">
            {`Your profile counts toward branch statistics (verified by ${
              trust.via ? VIA_TEXT[trust.via] : "the department"
            })`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <Badge tone="warning">Not counted yet</Badge>
          <p className="max-w-[60ch] text-ink">
            Your profile doesn&apos;t count toward statistics yet. Ask a batchmate from your branch
            (±1 year) to vouch for you.
          </p>
          <VouchLink />
        </div>
      )}
      {list.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
            Vouches you&apos;ve given
          </h3>
          <ul className="divide-y divide-rule border-y border-rule">
            {list.map((v) => (
              <li key={v.vouch_id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-ink">
                  {`${v.display_name}, batch of ${v.batch_year}`}
                </span>
                <Button
                  variant="ghost"
                  onClick={() => onWithdraw(v.vouch_id)}
                  aria-label={`Withdraw vouch for ${v.display_name}`}
                  className="shrink-0"
                >
                  Withdraw
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
