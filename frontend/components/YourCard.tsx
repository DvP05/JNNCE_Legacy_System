"use client";

import { useState } from "react";
import { CardFace } from "@/components/CardFace";
import { CHECK, CHECK_ROW } from "@/components/ConsentFields";
import { buttonClasses } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { errorMessage, setCardEnabled, type MyCardOut } from "@/lib/api";

export const SHOW_CARD_LABEL = "Show my card";
const COPIED = "Link copied";

/**
 * The /me card section: a switch, and while it is on a preview of exactly what
 * the public link shows, with the three ways to share it. An ineligible person
 * sees only the reason.
 */
export function YourCard({ initial, pending = false }: { initial: MyCardOut; pending?: boolean }) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function onToggle(next: boolean) {
    setState((s) => ({ ...s, enabled: next }));
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setState(await setCardEnabled(next));
    } catch (err) {
      setState((s) => ({ ...s, enabled: !next }));
      setError(errorMessage(err, "Couldn't change your card — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (!state.eligible) {
    return <p className="max-w-prose text-ink">{state.reason}</p>;
  }

  const { card, url } = state;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            role="switch"
            checked={state.enabled}
            disabled={busy || pending}
            onChange={(e) => onToggle(e.target.checked)}
            className={CHECK}
          />
          <span>{SHOW_CARD_LABEL}</span>
        </label>
        <FormError>{error}</FormError>
      </div>
      {state.enabled && card && url && (
        <>
          <CardFace card={card} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => copy(url)} className={buttonClasses({ variant: "secondary" })}>
              Copy link
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(url)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: "secondary" })}
            >
              Share on WhatsApp
            </a>
            <a href={`/card/${encodeURIComponent(card.slug)}/opengraph-image`} download="jnnce-legacy-card.png" className={buttonClasses({ variant: "secondary" })}>
              Download image
            </a>
          </div>
          <p role="status" className="min-h-5 text-sm text-ink-muted">
            {copied ? COPIED : ""}
          </p>
        </>
      )}
    </div>
  );
}
