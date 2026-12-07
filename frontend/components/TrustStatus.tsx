"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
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

const BTN =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 py-2 disabled:opacity-60";

function VouchLink() {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);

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
      input.current?.select();
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onCreate}
        disabled={busy}
        className={`${BTN} w-full bg-primary text-primary-foreground sm:w-auto`}
      >
        Create a vouch link
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {url && (
        <div className="space-y-2">
          <label htmlFor="vouch-url" className="block text-sm font-medium">
            Vouch link
          </label>
          <input
            id="vouch-url"
            ref={input}
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-11 w-full rounded-md border px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onCopy} className={`${BTN} border`}>
              Copy link
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                "Please vouch for my JNNCE Legacy profile: " + url,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${BTN} border`}
            >
              Share on WhatsApp
            </a>
            {copied && (
              <span role="status" className="self-center text-sm">
                Copied
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            The link works once and expires in 7 days.
          </p>
        </div>
      )}
    </div>
  );
}

export function TrustStatus({
  trust,
  given,
}: {
  trust: TrustOut;
  given: VouchGiven[];
}) {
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
    <section aria-labelledby="trust-h" className="space-y-3">
      <h2 id="trust-h" className="text-lg font-semibold">
        Verification
      </h2>
      {trust.counted ? (
        <p>
          {`Your profile counts toward branch statistics (verified by ${
            trust.via ? VIA_TEXT[trust.via] : "the department"
          })`}
        </p>
      ) : (
        <>
          <p>
            Your profile doesn&apos;t count toward statistics yet. Ask a batchmate from
            your branch (±1 year) to vouch for you.
          </p>
          <VouchLink />
        </>
      )}
      {list.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">Vouches you&apos;ve given</h3>
          <ul className="space-y-2">
            {list.map((v) => (
              <li
                key={v.vouch_id}
                className="flex items-center justify-between gap-3"
              >
                <span className="min-w-0 break-words">
                  {`${v.display_name}, batch of ${v.batch_year}`}
                </span>
                <button
                  type="button"
                  onClick={() => onWithdraw(v.vouch_id)}
                  aria-label={`Withdraw vouch for ${v.display_name}`}
                  className={`${BTN} shrink-0 border`}
                >
                  Withdraw
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
