"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  addEvent,
  deleteEvent,
  errorMessage,
  updateEvent,
  type Channel,
  type EventIn,
  type EventKind,
  type EventOut,
} from "@/lib/api";

const KIND_LABELS: Record<EventKind, string> = {
  course: "Course",
  project: "Project",
  internship: "Internship",
  job: "Job",
  honor: "Honor / award",
  certification: "Certification",
  higher_study: "Higher studies",
  other_outcome: "Other outcome",
};
const KINDS = Object.keys(KIND_LABELS) as EventKind[];
const OUTCOME_KINDS: EventKind[] = ["job", "higher_study", "other_outcome"];
const CHANNELS: { value: Channel; label: string }[] = [
  { value: "on_campus", label: "On campus" },
  { value: "off_campus", label: "Off campus" },
  { value: "ppo", label: "PPO from internship" },
  { value: "referral", label: "Referral" },
];

const isOutcome = (k: EventKind) => OUTCOME_KINDS.includes(k);
const nameLabel = (k: EventKind) =>
  k === "job" ? "Role" : k === "internship" ? "Role / title" : "Name";

type FormState = {
  kind: EventKind;
  name: string;
  org: string;
  title: string;
  semester: string;
  start: string;
  end: string;
  skills: string;
  channel: string;
};

const EMPTY: FormState = {
  kind: "course",
  name: "",
  org: "",
  title: "",
  semester: "",
  start: "",
  end: "",
  skills: "",
  channel: "",
};

function fromEvent(e: EventOut): FormState {
  return {
    kind: e.kind,
    name: e.name ?? "",
    org: e.org_name ?? "",
    title: e.title ?? "",
    semester: e.semester != null ? String(e.semester) : "",
    start: e.start_date ?? "",
    end: e.end_date ?? "",
    skills: e.skills.join(", "),
    channel: e.channel ?? "",
  };
}

/** Build the payload with only the fields the chosen kind allows. */
function toPayload(f: FormState): EventIn {
  const p: EventIn = {
    kind: f.kind,
    start_date: f.start || null,
    end_date: f.end || null,
  };
  if (f.kind === "other_outcome") p.title = f.title;
  else p.name = f.name;
  if (f.kind === "internship" || f.kind === "job") p.org_name = f.org;
  if (f.kind === "job" && f.channel) p.channel = f.channel as Channel;
  if (!isOutcome(f.kind) && f.semester) p.semester = Number(f.semester);
  if (f.kind === "project") {
    p.skills = f.skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return p;
}

const INPUT = "mt-1 min-h-11 w-full rounded-md border px-3 py-2";
const BTN = "min-h-11 rounded-md border px-4 py-2";

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function summary(e: EventOut): string {
  const parts: string[] = [KIND_LABELS[e.kind]];
  if (e.org_name) parts.push(e.org_name);
  if (e.channel)
    parts.push(CHANNELS.find((c) => c.value === e.channel)?.label ?? e.channel);
  if (e.skills.length) parts.push(e.skills.join(", "));
  return parts.join(" · ");
}

function EventRow({
  e,
  onEdit,
  onDelete,
  busy,
}: {
  e: EventOut;
  onEdit: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const label = e.name ?? e.title ?? KIND_LABELS[e.kind];
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border p-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="break-words font-medium">{label}</p>
        <p className="break-words text-sm text-muted-foreground">{summary(e)}</p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={BTN}
          onClick={onEdit}
          disabled={busy}
          aria-label={`Edit ${label}`}
        >
          Edit
        </button>
        <button
          type="button"
          className={BTN}
          onClick={onDelete}
          disabled={busy}
          aria-label={`Delete ${label}`}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

function groupEvents(events: EventOut[]) {
  const bySem = new Map<number, EventOut[]>();
  const unplaced: EventOut[] = [];
  const outcomes: EventOut[] = [];
  for (const e of events) {
    if (isOutcome(e.kind)) outcomes.push(e);
    else if (e.semester == null) unplaced.push(e);
    else bySem.set(e.semester, [...(bySem.get(e.semester) ?? []), e]);
  }
  const groups: { title: string; items: EventOut[] }[] = [...bySem.keys()]
    .sort((a, b) => a - b)
    .map((s) => ({ title: `Semester ${s}`, items: bySem.get(s)! }));
  if (unplaced.length) groups.push({ title: "No semester", items: unplaced });
  if (outcomes.length) groups.push({ title: "Outcomes", items: outcomes });
  return groups;
}

export function TimelineEditor({ events }: { events: EventOut[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError(null);
  };
  const outcome = isOutcome(form.kind);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = toPayload(form);
      if (editingId == null) await addEvent(payload);
      else await updateEvent(editingId, payload);
      setForm({ ...EMPTY, kind: editingId == null ? form.kind : "course" });
      setEditingId(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save this entry — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: number) {
    setBusy(true);
    setError(null);
    try {
      await deleteEvent(id);
      if (editingId === id) {
        setEditingId(null);
        setForm(EMPTY);
      }
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this entry — try again."));
    } finally {
      setBusy(false);
    }
  }

  function onEdit(ev: EventOut) {
    setEditingId(ev.id);
    setForm(fromEvent(ev));
    setError(null);
  }

  const groups = groupEvents(events);

  return (
    <div className="space-y-6">
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing on your timeline yet. Add your first course, project or
          outcome below.
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.title} className="space-y-2">
            <h3 className="font-semibold">{g.title}</h3>
            <ul className="space-y-2">
              {g.items.map((ev) => (
                <EventRow
                  key={ev.id}
                  e={ev}
                  busy={busy}
                  onEdit={() => onEdit(ev)}
                  onDelete={() => onDelete(ev.id)}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <fieldset className="min-w-0 space-y-4">
          <legend className="font-semibold">
            {editingId == null ? "Add to your timeline" : "Edit entry"}
          </legend>
          <Field id="ev_kind" label="Kind">
            <select
              id="ev_kind"
              value={form.kind}
              onChange={(e) => set({ kind: e.target.value as EventKind })}
              className={INPUT}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          {form.kind === "other_outcome" ? (
            <Field id="ev_title" label="Title">
              <input
                id="ev_title"
                required
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                className={INPUT}
              />
            </Field>
          ) : (
            <Field id="ev_name" label={nameLabel(form.kind)}>
              <input
                id="ev_name"
                required
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
                className={INPUT}
              />
            </Field>
          )}
          {(form.kind === "internship" || form.kind === "job") && (
            <Field id="ev_org" label="Company">
              <input
                id="ev_org"
                required
                value={form.org}
                onChange={(e) => set({ org: e.target.value })}
                className={INPUT}
              />
            </Field>
          )}
          {form.kind === "job" && (
            <Field id="ev_channel" label="How you got in">
              <select
                id="ev_channel"
                value={form.channel}
                onChange={(e) => set({ channel: e.target.value })}
                className={INPUT}
              >
                <option value="">Not specified</option>
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!outcome && (
            <Field id="ev_semester" label="Semester">
              <select
                id="ev_semester"
                value={form.semester}
                onChange={(e) => set({ semester: e.target.value })}
                className={INPUT}
              >
                <option value="">Not specified</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {form.kind === "project" && (
            <Field id="ev_skills" label="Skills (comma separated)">
              <input
                id="ev_skills"
                value={form.skills}
                onChange={(e) => set({ skills: e.target.value })}
                className={INPUT}
              />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="ev_start" label="Start date">
              <input
                id="ev_start"
                type="date"
                value={form.start}
                onChange={(e) => set({ start: e.target.value })}
                className={INPUT}
              />
            </Field>
            <Field id="ev_end" label="End date">
              <input
                id="ev_end"
                type="date"
                value={form.end}
                onChange={(e) => set({ end: e.target.value })}
                className={INPUT}
              />
            </Field>
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60 sm:w-auto"
          >
            {editingId == null ? "Add to timeline" : "Save changes"}
          </button>
          {editingId != null && (
            <button
              type="button"
              className={`${BTN} w-full sm:w-auto`}
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
                setError(null);
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
