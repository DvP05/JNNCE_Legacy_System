"use client";

import type { FormEvent } from "react";
import { Autocomplete } from "@/components/Autocomplete";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import type { EventKind, SearchKind } from "@/lib/api";
import { CHANNELS, KIND_LABELS, KINDS, isOutcome, nameLabel, type FormState } from "@/lib/timeline";

/** What the Name / Role field suggests, per kind (the backend's entity kind for it). Others stay plain. */
const NAME_KINDS: Partial<Record<EventKind, readonly SearchKind[]>> = {
  course: ["course"],
  project: ["project_domain"],
  job: ["role"],
};
const COMPANY: readonly SearchKind[] = ["company"];

/** Controlled add/edit form for one timeline entry; shows only the fields the kind allows. */
export function EventForm({
  value: form,
  editing,
  busy,
  locked = false,
  error,
  onChange,
  onSubmit,
  onCancel,
}: {
  value: FormState;
  editing: boolean;
  busy: boolean;
  /** Read-only (claim awaiting approval): every field and button is disabled. */
  locked?: boolean;
  error: string | null;
  onChange: (patch: Partial<FormState>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const outcome = isOutcome(form.kind);
  const nameKinds = NAME_KINDS[form.kind];

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset disabled={locked} className="min-w-0 space-y-4">
        <legend className="mb-4 font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          {editing ? "Edit entry" : "Add to your timeline"}
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            as="select"
            id="ev_kind"
            label="Kind"
            value={form.kind}
            onChange={(e) => onChange({ kind: e.target.value as EventKind })}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </Field>
          {form.kind === "other_outcome" ? (
            <Field
              id="ev_title"
              label="Title"
              required
              value={form.title}
              onChange={(e) => onChange({ title: e.target.value })}
            />
          ) : nameKinds ? (
            // Suggests the safe vocabulary; anything typed is still accepted.
            <Autocomplete
              id="ev_name"
              label={nameLabel(form.kind)}
              required
              kinds={nameKinds}
              value={form.name}
              onValueChange={(name) => onChange({ name })}
              onSelect={(hit) => onChange({ name: hit.name })}
            />
          ) : (
            <Field
              id="ev_name"
              label={nameLabel(form.kind)}
              required
              value={form.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          )}
          {(form.kind === "internship" || form.kind === "job") && (
            <Autocomplete
              id="ev_org"
              label="Company"
              required
              kinds={COMPANY}
              value={form.org}
              onValueChange={(org) => onChange({ org })}
              onSelect={(hit) => onChange({ org: hit.name })}
            />
          )}
          {form.kind === "job" && (
            <Field
              as="select"
              id="ev_channel"
              label="How you got in"
              value={form.channel}
              onChange={(e) => onChange({ channel: e.target.value })}
            >
              <option value="">Not specified</option>
              {CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Field>
          )}
          {!outcome && (
            <Field
              as="select"
              id="ev_semester"
              label="Semester"
              value={form.semester}
              onChange={(e) => onChange({ semester: e.target.value })}
            >
              <option value="">Not specified</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Field>
          )}
          {form.kind === "project" && (
            <Field
              id="ev_skills"
              label="Skills (comma separated)"
              value={form.skills}
              onChange={(e) => onChange({ skills: e.target.value })}
              className="sm:col-span-2"
            />
          )}
          <Field
            id="ev_start"
            label="Start date"
            type="date"
            value={form.start}
            onChange={(e) => onChange({ start: e.target.value })}
          />
          <Field
            id="ev_end"
            label="End date"
            type="date"
            value={form.end}
            onChange={(e) => onChange({ end: e.target.value })}
          />
        </div>
      </fieldset>
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy} className="w-full sm:w-auto">
          {editing ? "Save changes" : "Add to timeline"}
        </Button>
        {editing && (
          <Button variant="secondary" disabled={locked} onClick={onCancel} className="w-full sm:w-auto">
            Cancel edit
          </Button>
        )}
      </div>
    </form>
  );
}
