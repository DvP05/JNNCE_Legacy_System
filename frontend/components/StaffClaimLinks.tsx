"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { createClaimLink, errorMessage } from "@/lib/api";

export function StaffClaimLinks() {
  const [id, setId] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
      (document.getElementById("claim-url") as HTMLInputElement | null)?.select();
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          id="claim-person-id"
          label="Person ID"
          inputMode="numeric"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setUrl(null);
            setCopied(false);
            setError(null);
          }}
          className="sm:max-w-48 lg:max-w-none"
        />
        <Button type="submit" disabled={busy || personId === null} className="w-full sm:w-auto">
          Create claim link
        </Button>
      </form>
      <FormError>{error}</FormError>
      {url && (
        <div className="space-y-3">
          <Field
            id="claim-url"
            label="Claim link"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            hint="Shown once — copy it now. It works once and expires in 14 days."
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={onCopy}>
              Copy link
            </Button>
            {copied && (
              <p role="status" className="text-sm font-medium text-ink">
                Copied.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
