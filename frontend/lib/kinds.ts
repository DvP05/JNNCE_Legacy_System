// The five safe-vocabulary kinds and their labels. Kept tiny on purpose: the
// header search (on every route) imports it, so nothing heavier may come along.
import type { ConstellationKind } from "@/lib/api";

export const KINDS: readonly ConstellationKind[] = ["role", "course", "skill", "company", "project_domain"];

export const KIND_LABEL: Record<ConstellationKind, string> = {
  role: "Role",
  course: "Course",
  skill: "Skill",
  company: "Company",
  project_domain: "Project area",
};

export const KIND_PLURAL: Record<ConstellationKind, string> = {
  role: "Roles",
  course: "Courses",
  skill: "Skills",
  company: "Companies",
  project_domain: "Project areas",
};

// Chart palette (/.ux-profile.md): maroon = roles, path orange = courses, teal = skills,
// violet = companies, ochre = project areas. The one kind -> chart token map; the swatch
// classes and the graph's colours (lib/constellation.ts, which adds the hex values) both derive from it.
export const KIND_TOKEN = {
  role: "chart-2",
  course: "chart-1",
  skill: "chart-3",
  company: "chart-4",
  project_domain: "chart-5",
} as const satisfies Record<ConstellationKind, string>;

/** Swatch classes (full strings so Tailwind sees them; they switch in dark mode). */
export const KIND_BG: Record<ConstellationKind, string> = {
  role: "bg-chart-2",
  course: "bg-chart-1",
  skill: "bg-chart-3",
  company: "bg-chart-4",
  project_domain: "bg-chart-5",
};
