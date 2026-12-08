"use client";

import { Field } from "@/components/ui/Field";
import type { Visibility } from "@/lib/api";

export const REQUIRED_CONSENT = "Store my profile so juniors can learn from my path (required)";
export const ADULT_ATTESTATION = "I am 18 or older";
export const LISTING_CONSENT =
  "Show my name on seniors lists and Path Twins (you can turn this off any time)";

/** A ≥44px tap row: native checkbox (ink accent, visible focus ring) + its label text. */
export const CHECK_ROW =
  "flex min-h-11 cursor-pointer items-start gap-3 py-2 text-ink has-disabled:cursor-not-allowed has-disabled:text-ink-muted";
export const CHECK =
  "mt-0.5 size-5 shrink-0 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function VisibilitySelect({
  value,
  onChange,
}: {
  value: Visibility;
  onChange: (v: Visibility) => void;
}) {
  return (
    <Field
      as="select"
      id="visibility"
      label="Visibility"
      value={value}
      onChange={(e) => onChange(e.target.value as Visibility)}
    >
      <option value="aggregate_only">Counted anonymously only</option>
      <option value="public_campus">Public on campus (named)</option>
    </Field>
  );
}

export function ConsentFields(props: {
  visibility: Visibility;
  storage: boolean;
  listing: boolean;
  adult: boolean;
  onStorage: (v: boolean) => void;
  onListing: (v: boolean) => void;
  onAdult: (v: boolean) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
        Consent
      </legend>
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          checked={props.storage}
          onChange={(e) => props.onStorage(e.target.checked)}
          className={CHECK}
        />
        <span>{REQUIRED_CONSENT}</span>
      </label>
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          checked={props.listing}
          disabled={props.visibility !== "public_campus"}
          onChange={(e) => props.onListing(e.target.checked)}
          className={CHECK}
        />
        <span>{LISTING_CONSENT}</span>
      </label>
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          checked={props.adult}
          onChange={(e) => props.onAdult(e.target.checked)}
          className={CHECK}
        />
        <span>{ADULT_ATTESTATION}</span>
      </label>
    </fieldset>
  );
}
