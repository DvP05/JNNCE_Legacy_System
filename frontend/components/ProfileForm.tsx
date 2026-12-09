"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { createProfile, errorMessage, updateProfile, type Visibility } from "@/lib/api";
import { BRANCHES } from "@/lib/branches";

import {
  ADULT_ATTESTATION,
  CHECK,
  CHECK_ROW,
  ConsentFields,
  LISTING_CONSENT,
  REQUIRED_CONSENT,
  VisibilitySelect,
} from "@/components/ConsentFields";

export { ADULT_ATTESTATION, LISTING_CONSENT, REQUIRED_CONSENT };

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
  // Validation goes to the field; the server's answer to the form. Never both.
  const [nameError, setNameError] = useState<string | null>(null);
  const [yearError, setYearError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = storage && adult && (visibility !== "public_campus" || listing) && !busy;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const display = name.trim();
    const batch = Number(year);
    setError(null);
    const badName = display.length < 2;
    const badYear = !Number.isInteger(batch) || batch < 1990 || batch > 2035;
    setNameError(badName ? "Enter your name (at least 2 characters)" : null);
    setYearError(badYear ? "Enter your batch year, for example 2024" : null);
    if (badName || badYear) return;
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
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field
        id="display_name"
        label="Display name"
        autoComplete="name"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setNameError(null);
        }}
        error={nameError}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="batch_year"
          label="Batch year"
          inputMode="numeric"
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            setYearError(null);
          }}
          error={yearError}
        />
        <Field
          as="select"
          id="branch"
          label="Branch"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
        >
          {BRANCHES.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </Field>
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
      <FormError>{error}</FormError>
      <Button type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
        Create my profile
      </Button>
    </form>
  );
}

export function VisibilitySwitch({
  visibility,
  pending = false,
}: {
  visibility: Visibility;
  pending?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [on, setOn] = useState(visibility === "public_campus" && !pending);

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
    <div className="space-y-2">
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={busy || pending}
          aria-describedby={pending ? "visibility-locked" : undefined}
          onChange={(e) => onToggle(e.target.checked)}
          className={CHECK}
        />
        <span>{LISTING_CONSENT}</span>
      </label>
      {pending && (
        <p id="visibility-locked" className="text-sm text-ink-muted">
          {PENDING_LOCKED}
        </p>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
