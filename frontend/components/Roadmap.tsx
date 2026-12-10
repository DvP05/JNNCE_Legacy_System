"use client";

import { useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import {
  addRoadmapStep,
  deleteRoadmapStep,
  errorMessage,
  moveRoadmapStep,
  updateRoadmapStep,
  type RoadmapStep,
  type StepStatus,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const TITLE_MAX = 120;
const NOTE_MAX = 500;

const STATUSES: ReadonlyArray<{ value: StepStatus; label: string }> = [
  { value: "planned", label: "Planned" },
  { value: "doing", label: "Doing" },
  { value: "done", label: "Done" },
];

const KIND_LABEL: Record<string, string> = {
  course: "Course",
  internship: "Internship",
  skill: "Skill",
  project_domain: "Project area",
};

const iconButton =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-rule bg-card text-ink " +
  "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:pointer-events-none disabled:opacity-40";

function Arrow({ up }: { up: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      <path d={up ? "M8 13V3M3.5 7.5L8 3l4.5 4.5" : "M8 3v10M3.5 8.5L8 13l4.5-4.5"} />
    </svg>
  );
}

/** Planned / Doing / Done as one segmented radio group; each segment is a 44px tap target. */
function StatusControl({
  step,
  disabled,
  onChange,
}: {
  step: RoadmapStep;
  disabled: boolean;
  onChange: (s: StepStatus) => void;
}) {
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="sr-only">{`Status of ${step.title}`}</legend>
      <div className="inline-flex rounded-md border border-rule bg-paper-deep p-0.5">
        {STATUSES.map((s) => (
          <label key={s.value} className="relative cursor-pointer has-disabled:cursor-not-allowed">
            <input
              type="radio"
              name={`status-${step.id}`}
              value={s.value}
              checked={step.status === s.value}
              onChange={() => onChange(s.value)}
              className="peer sr-only"
            />
            <span
              className={cn(
                "flex min-h-11 min-w-[4.5rem] items-center justify-center rounded-[4px] px-3 text-sm font-medium text-ink-muted",
                "transition-colors duration-150 motion-reduce:transition-none",
                "peer-checked:bg-card peer-checked:text-ink peer-checked:shadow-sm",
                "peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-ring",
                "peer-disabled:opacity-60",
              )}
            >
              {s.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const STATUS_LABEL: Record<StepStatus, string> = { planned: "Planned", doing: "Doing", done: "Done" };

function stepLabel(s: RoadmapStep, i: number) {
  return [`Step ${String(i + 1).padStart(2, "0")}`, KIND_LABEL[s.kind ?? ""] ?? "Own step"];
}

/** A student's roadmap as their proctor sees it: steps, status and notes, nothing to change. */
function RoadmapView({ steps }: { steps: RoadmapStep[] }) {
  if (steps.length === 0) {
    return (
      <div className="space-y-1">
        <p className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">Nothing planned yet</p>
        <p className="max-w-[60ch] text-ink-muted">They haven&apos;t added any steps.</p>
      </div>
    );
  }
  const done = steps.filter((s) => s.status === "done").length;
  return (
    <div className="space-y-5">
      <FileLabel parts={[`${steps.length} ${steps.length === 1 ? "step" : "steps"}`, `${done} done`]} />
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <Card as="li" key={s.id} className="space-y-3">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 space-y-1.5">
                <FileLabel parts={stepLabel(s, i)} />
                <h4
                  className={cn(
                    "break-words font-display text-xl font-bold leading-tight tracking-[-0.01em]",
                    s.status === "done" ? "text-ink-muted" : "text-ink",
                  )}
                >
                  {s.title}
                </h4>
              </div>
              <Badge tone={s.status === "done" ? "success" : s.status === "doing" ? "warning" : "neutral"}>
                {STATUS_LABEL[s.status]}
              </Badge>
            </div>
            {s.note && <p className="max-w-[60ch] whitespace-pre-line break-words text-ink">{s.note}</p>}
          </Card>
        ))}
      </ol>
    </div>
  );
}

/**
 * The student's own roadmap. Controlled: the parent holds the steps so gaps
 * added from the radar appear here too. Each change goes straight to the API;
 * the server's answer replaces the local copy. `readOnly` shows it to a proctor.
 */
export function Roadmap(
  props:
    | { steps: RoadmapStep[]; readOnly: true }
    | { steps: RoadmapStep[]; onStepsChange: (steps: RoadmapStep[]) => void; pending?: boolean; readOnly?: false },
) {
  if (props.readOnly) return <RoadmapView steps={props.steps} />;
  return <RoadmapEditor {...props} />;
}

function RoadmapEditor({
  steps,
  onStepsChange,
  pending = false,
}: {
  steps: RoadmapStep[];
  onStepsChange: (steps: RoadmapStep[]) => void;
  pending?: boolean;
}) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [adding, setAdding] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  // Steps whose delete is queued or in flight: their other controls stop.
  const [deleting, setDeleting] = useState<ReadonlySet<number>>(new Set());
  const deletingRef = useRef<ReadonlySet<number>>(deleting);

  // Changes run one at a time, in the order they were asked for, against the
  // newest steps. Nothing is disabled while one runs: blurring a note starts a
  // save on mousedown, and the click that caused the blur must still land.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef(0);
  const current = useRef(steps);
  current.current = steps;
  const commit = (next: RoadmapStep[]) => {
    current.current = next;
    onStepsChange(next);
  };

  const done = steps.filter((s) => s.status === "done").length;
  const noteOf = (s: RoadmapStep) => notes[s.id] ?? s.note ?? "";

  function run(fn: () => Promise<void>, fallback: string): Promise<void> {
    // Cleared when the user acts, not when a queued job starts, so an earlier
    // job's error stays up until the next action.
    setError(null);
    setSaved("");
    const start = async () => {
      try {
        await fn();
      } catch (e) {
        setError(errorMessage(e, fallback));
      } finally {
        inFlight.current -= 1;
      }
    };
    // Idle: start now (the request goes out with the click). Busy: wait in line.
    const next = inFlight.current === 0 ? start() : queue.current.then(start);
    inFlight.current += 1;
    queue.current = next;
    return next;
  }

  const replace = (next: RoadmapStep) => current.current.map((s) => (s.id === next.id ? next : s));

  const gone = (id: number) => deletingRef.current.has(id);
  const markDeleting = (id: number, on: boolean) => {
    const next = new Set(deletingRef.current);
    if (on) next.add(id);
    else next.delete(id);
    deletingRef.current = next;
    setDeleting(next);
  };

  function onStatus(step: RoadmapStep, status: StepStatus) {
    if (gone(step.id)) return;
    run(async () => {
      commit(replace(await updateRoadmapStep(step.id, { status })));
    }, "Couldn't change the status — try again.");
  }

  function onMove(step: RoadmapStep, direction: "up" | "down") {
    if (gone(step.id)) return;
    run(async () => {
      commit(await moveRoadmapStep(step.id, direction));
      // Reordering moves the row's DOM nodes, which drops focus: put it back on
      // the same button, or its twin if this one is now at an edge.
      requestAnimationFrame(() => {
        const same = document.getElementById(`move-${step.id}-${direction}`) as HTMLButtonElement | null;
        const other = document.getElementById(
          `move-${step.id}-${direction === "up" ? "down" : "up"}`,
        ) as HTMLButtonElement | null;
        (same && !same.disabled ? same : other)?.focus();
      });
    }, "Couldn't move this step — try again.");
  }

  function onNoteBlur(step: RoadmapStep) {
    const value = noteOf(step).trim();
    if (gone(step.id) || value === (step.note ?? "")) return;
    run(async () => {
      commit(replace(await updateRoadmapStep(step.id, { note: value || null })));
      // Drop the draft only if nothing was typed since this save began; a newer
      // draft stays in the field and is saved on its own blur.
      setNotes((n) => {
        if (n[step.id] === undefined || n[step.id].trim() !== value) return n;
        const rest = { ...n };
        delete rest[step.id];
        return rest;
      });
      setSaved(`Note saved for ${step.title}.`);
    }, "Couldn't save the note — try again.");
  }

  function onDelete(step: RoadmapStep) {
    setArmed(null);
    if (gone(step.id)) return;
    markDeleting(step.id, true);
    run(async () => {
      try {
        await deleteRoadmapStep(step.id);
      } catch (e) {
        markDeleting(step.id, false);
        throw e;
      }
      commit(current.current.filter((s) => s.id !== step.id));
    }, "Couldn't delete this step — try again.");
  }

  function onAdd(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || pending || adding) return;
    setAdding(true);
    run(async () => {
      const step = await addRoadmapStep({ title: t });
      commit([...current.current, step]);
      setTitle("");
    }, "Couldn't add this step — try again.").finally(() => setAdding(false));
  }

  return (
    <div className="space-y-5">
      {steps.length > 0 ? (
        <>
          <FileLabel parts={[`${steps.length} ${steps.length === 1 ? "step" : "steps"}`, `${done} done`]} />
          <ol className="space-y-3">
            {steps.map((s, i) => (
              <Card as="li" key={s.id} className="space-y-4">
                <div className="min-w-0 space-y-1.5">
                  <FileLabel parts={[stepLabel(s, i)[0], KIND_LABEL[s.kind ?? ""] ?? "Your own step"]} />
                  <h4
                    className={cn(
                      "break-words font-display text-xl font-bold leading-tight tracking-[-0.01em]",
                      s.status === "done" ? "text-ink-muted" : "text-ink",
                    )}
                  >
                    {s.title}
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusControl step={s} disabled={pending || deleting.has(s.id)} onChange={(v) => onStatus(s, v)} />
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <button
                      type="button"
                      className={iconButton}
                      id={`move-${s.id}-up`}
                      disabled={pending || deleting.has(s.id) || i === 0}
                      onClick={() => onMove(s, "up")}
                      aria-label={`Move ${s.title} up`}
                      title="Move up"
                    >
                      <Arrow up />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      id={`move-${s.id}-down`}
                      disabled={pending || deleting.has(s.id) || i === steps.length - 1}
                      onClick={() => onMove(s, "down")}
                      aria-label={`Move ${s.title} down`}
                      title="Move down"
                    >
                      <Arrow up={false} />
                    </button>
                    <InlineConfirm
                      subject={s.title}
                      armed={armed === s.id}
                      disabled={pending || deleting.has(s.id)}
                      onArm={() => setArmed(s.id)}
                      onCancel={() => setArmed(null)}
                      onConfirm={() => onDelete(s)}
                    />
                  </div>
                </div>
                <Field
                  as="textarea"
                  id={`step-note-${s.id}`}
                  label={
                    <>
                      Note <span className="sr-only">{`for ${s.title}`}</span>
                    </>
                  }
                  rows={2}
                  maxLength={NOTE_MAX}
                  disabled={pending}
                  placeholder="What you'll do, or what you learned"
                  value={noteOf(s)}
                  onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                  onBlur={() => onNoteBlur(s)}
                />
              </Card>
            ))}
          </ol>
        </>
      ) : (
        <div className="space-y-1">
          <p className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">Nothing planned yet</p>
          <p className="max-w-[60ch] text-ink-muted">
            Add a gap from the list above, or write your own step below.
          </p>
        </div>
      )}

      <FormError>{error}</FormError>
      <p aria-live="polite" className="sr-only">
        {saved}
      </p>

      <form onSubmit={onAdd} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field
          id="step-new"
          className="flex-1"
          label="Add your own step"
          maxLength={TITLE_MAX}
          disabled={pending}
          placeholder="e.g. Finish the DBMS mini-project"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" disabled={pending || adding || title.trim() === ""} className="w-full sm:w-auto">
          Add step
        </Button>
      </form>
    </div>
  );
}
