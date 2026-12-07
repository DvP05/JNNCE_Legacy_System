"use client";

import { useRef, useState, type FormEvent } from "react";
import { createClaimLink, errorMessage } from "@/lib/api";

const BTN =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 py-2 disabled:opacity-60";

export function StaffClaimLinks() {
  const [id, setId] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const personId = /^\d+$/.test(id.trim()) ? Number(id.trim()) : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (personId === null) return;
    setBusy(true);
    setError(null);
    setUrl(null);
    setCopied(false);
    try {
      setUrl((await createClaimLink(personId)).url);
    } catch (err) {
      setError(errorMessage(err, "Couldn't create a claim link — try again."));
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
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label htmlFor="claim-person-id" className="block text-sm font-medium">
            Person ID
          </label>
          <input
            id="claim-person-id"
            inputMode="numeric"
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setUrl(null);
              setCopied(false);
              setError(null);
            }}
            className="mt-1 min-h-11 w-full rounded-md border px-3 py-2 sm:w-48"
          />
        </div>
        <button
          type="submit"
          disabled={busy || personId === null}
          className={`${BTN} w-full bg-primary text-primary-foreground sm:w-auto`}
        >
          Create claim link
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {url && (
        <div className="space-y-2">
          <label htmlFor="claim-url" className="block text-sm font-medium">
            Claim link
          </label>
          <input
            id="claim-url"
            ref={input}
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-11 w-full rounded-md border px-3 py-2 text-sm"
          />
          <p className="text-sm text-muted-foreground">
            Shown once — copy it now. It works once and expires in 14 days.
          </p>
          <button type="button" onClick={onCopy} className={`${BTN} border`}>
            Copy link
          </button>
          {copied && (
            <p role="status" className="text-sm">
              Copied.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
