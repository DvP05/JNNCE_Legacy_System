"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  createProfile,
  errorMessage,
  updateProfile,
  type Visibility,
} from "@/lib/api";
import { BRANCHES } from "@/lib/branches";

export const REQUIRED_CONSENT =
  "Store my profile so juniors can learn from my path (required)";
export const ADULT_ATTESTATION = "I am 18 or older";
export const LISTING_CONSENT =
  "Show my name on seniors lists and Path Twins (you can turn this off any time)";

const INPUT = "mt-1 min-h-11 w-full rounded-md border px-3 py-2";
const CHECK_ROW = "flex min-h-11 items-start gap-3 py-2";
const CHECK = "mt-1 size-5 shrink-0";

export function ProfileForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [branch, setBranch] = useState(BRANCHES[0].code);
  const [visibility, setVisibility] = useState<Visibility>("aggregate_only");
  const [storage, setStorage] = useState(false);
  const [listing, setListing] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit =
    storage && adult && (visibility !== "public_campus" || listing) && !busy;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const display = name.trim();
    const batch = Number(year);
    if (display.length < 2) return setError("Enter your name (at least 2 characters)");
    if (!Number.isInteger(batch) || batch < 1990 || batch > 2035)
      return setError("Enter your batch year, for example 2024");
    setError(null);
    setBusy(true);
    try {
      await createProfile({
        display_name: display,
        batch_year: batch,
        branch_code: branch,
        visibility,
        consent_profile_storage: true,
        confirm_adult: true,
        consent_public_listing: listing,
      });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't create your profile — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      <div>
        <label htmlFor="display_name" className="block text-sm font-medium">
          Display name
        </label>
        <input
          id="display_name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={INPUT}
        />
      </div>
      <div>
        <label htmlFor="batch_year" className="block text-sm font-medium">
          Batch year
        </label>
        <input
          id="batch_year"
          inputMode="numeric"
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className={INPUT}
        />
      </div>
      <div>
        <label htmlFor="branch" className="block text-sm font-medium">
          Branch
        </label>
        <select
          id="branch"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          className={INPUT}
        >
          {BRANCHES.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="visibility" className="block text-sm font-medium">
          Visibility
        </label>
        <select
          id="visibility"
          value={visibility}
          onChange={(e) => {
            const v = e.target.value as Visibility;
            setVisibility(v);
            if (v !== "public_campus") setListing(false);
          }}
          className={INPUT}
        >
          <option value="aggregate_only">Counted anonymously only</option>
          <option value="public_campus">Public on campus (named)</option>
        </select>
      </div>
      <div>
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            checked={storage}
            onChange={(e) => setStorage(e.target.checked)}
            className={CHECK}
          />
          <span>{REQUIRED_CONSENT}</span>
        </label>
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            checked={listing}
            disabled={visibility !== "public_campus"}
            onChange={(e) => setListing(e.target.checked)}
            className={CHECK}
          />
          <span>{LISTING_CONSENT}</span>
        </label>
        <label className={CHECK_ROW}>
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            className={CHECK}
          />
          <span>{ADULT_ATTESTATION}</span>
        </label>
      </div>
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
        Create my profile
      </button>
    </form>
  );
}

export function VisibilitySwitch({ visibility }: { visibility: Visibility }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [on, setOn] = useState(visibility === "public_campus");

  async function onToggle(next: boolean) {
    setOn(next);
    setBusy(true);
    setError(null);
    try {
      await updateProfile(
        next
          ? { visibility: "public_campus", consent_public_listing: true }
          : { visibility: "aggregate_only" },
      );
      router.refresh();
    } catch (err) {
      setOn(!next);
      setError(errorMessage(err, "Couldn't change visibility — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={busy}
          onChange={(e) => onToggle(e.target.checked)}
          className={CHECK}
        />
        <span>{LISTING_CONSENT}</span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
