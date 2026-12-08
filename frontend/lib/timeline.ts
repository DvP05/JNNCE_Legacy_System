// Timeline form model shared by EventForm, EventList and TimelineEditor.
import type { Channel, EventIn, EventKind, EventOut } from "@/lib/api";

export const KIND_LABELS: Record<EventKind, string> = {
  course: "Course",
  project: "Project",
  internship: "Internship",
  job: "Job",
  honor: "Honor / award",
  certification: "Certification",
  higher_study: "Higher studies",
  other_outcome: "Other outcome",
};
export const KINDS = Object.keys(KIND_LABELS) as EventKind[];
const OUTCOME_KINDS: EventKind[] = ["job", "higher_study", "other_outcome"];
export const CHANNELS: { value: Channel; label: string }[] = [
  { value: "on_campus", label: "On campus" },
  { value: "off_campus", label: "Off campus" },
  { value: "ppo", label: "PPO from internship" },
  { value: "referral", label: "Referral" },
];

export const isOutcome = (k: EventKind) => OUTCOME_KINDS.includes(k);
export const nameLabel = (k: EventKind) =>
  k === "job" ? "Role" : k === "internship" ? "Role / title" : "Name";

export type FormState = {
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

export const EMPTY_FORM: FormState = {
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

export function fromEvent(e: EventOut): FormState {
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
export function toPayload(f: FormState): EventIn {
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

export function eventLabel(e: EventOut): string {
  return e.name ?? e.title ?? KIND_LABELS[e.kind];
}

export function eventSummary(e: EventOut): string {
  const parts: string[] = [KIND_LABELS[e.kind]];
  if (e.org_name) parts.push(e.org_name);
  if (e.channel) parts.push(CHANNELS.find((c) => c.value === e.channel)?.label ?? e.channel);
  if (e.skills.length) parts.push(e.skills.join(", "));
  return parts.join(" · ");
}

export function groupEvents(events: EventOut[]) {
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
