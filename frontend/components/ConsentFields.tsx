"use client";

import type { Visibility } from "@/lib/api";

export const REQUIRED_CONSENT =
  "Store my profile so juniors can learn from my path (required)";
export const ADULT_ATTESTATION = "I am 18 or older";
export const LISTING_CONSENT =
  "Show my name on seniors lists and Path Twins (you can turn this off any time)";

export const INPUT = "mt-1 min-h-11 w-full rounded-md border px-3 py-2";
export const CHECK_ROW = "flex min-h-11 items-start gap-3 py-2";
export const CHECK = "mt-1 size-5 shrink-0";

export function VisibilitySelect({
  value,
  onChange,
}: {
  value: Visibility;
  onChange: (v: Visibility) => void;
}) {
  return (
    <div>
      <label htmlFor="visibility" className="block text-sm font-medium">
        Visibility
      </label>
      <select
        id="visibility"
        value={value}
        onChange={(e) => onChange(e.target.value as Visibility)}
        className={INPUT}
      >
        <option value="aggregate_only">Counted anonymously only</option>
        <option value="public_campus">Public on campus (named)</option>
      </select>
    </div>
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
    <div>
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
    </div>
  );
}
