// Pure helpers for the Legacy Constellation (no sigma here: this module is
// shared by the list, the panel and the graph). Counts are only ever the API's.
import type { ConstellationKind, ConstellationNode, ConstellationResult } from "@/lib/api";
import { tokens, type Theme } from "@/lib/tokens";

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

// Chart palette (/.ux-profile.md): maroon = roles, path orange = courses,
// teal = skills, violet = companies, ochre = project areas. Light values are
// exactly #8A1C2B #E4572E #2F7D79 #6C4AB6 #B7791F; dark uses the AA-checked
// dark chart tokens (npm run check:contrast covers both on paper and card).
const KIND_TOKEN = {
  role: "chart-2",
  course: "chart-1",
  skill: "chart-3",
  company: "chart-4",
  project_domain: "chart-5",
} as const satisfies Record<ConstellationKind, keyof (typeof tokens)["light"]>;

/** Swatch classes (full strings so Tailwind sees them; they switch in dark mode). */
export const KIND_BG: Record<ConstellationKind, string> = {
  role: "bg-chart-2",
  course: "bg-chart-1",
  skill: "bg-chart-3",
  company: "bg-chart-4",
  project_domain: "bg-chart-5",
};

export function kindColor(kind: ConstellationKind, theme: Theme): string {
  return tokens[theme][KIND_TOKEN[kind]];
}

/** The graph canvas height; the loader reserves the same space before the chunk arrives. */
export const GRAPH_HEIGHT = "h-[460px] lg:h-[600px]";

export type Connection = { node: ConstellationNode; people: number };

/** The node's neighbours with the shared-people count from the edge, most first (then name). */
export function connectionsOf(data: ConstellationResult, id: string): Connection[] {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const out: Connection[] = [];
  for (const e of data.edges) {
    const other = e.source === id ? e.target : e.target === id ? e.source : null;
    const node = other ? byId.get(other) : undefined;
    if (node) out.push({ node, people: e.people });
  }
  return out.sort((a, b) => b.people - a.people || a.node.name.localeCompare(b.node.name));
}

const byPeople = (a: ConstellationNode, b: ConstellationNode) =>
  b.people - a.people || a.name.localeCompare(b.name);

/** Kinds in KINDS order (empty kinds dropped), nodes people desc inside each. */
export function groupByKind(nodes: readonly ConstellationNode[]): [ConstellationKind, ConstellationNode[]][] {
  return KINDS.map((k) => [k, nodes.filter((n) => n.kind === k).sort(byPeople)] as [ConstellationKind, ConstellationNode[]])
    .filter(([, ns]) => ns.length > 0);
}

/** Ids of the `n` nodes with most people (ties by name). */
export function topLabelled(nodes: readonly ConstellationNode[], n: number): Set<string> {
  return new Set([...nodes].sort(byPeople).slice(0, n).map((x) => x.id));
}

/** Footnote for edges held back by the k-rule (same wording as the River's). */
export function hiddenNote(hidden: number): string | null {
  if (hidden <= 0) return null;
  return `${hidden} smaller ${hidden === 1 ? "connection" : "connections"} hidden to protect privacy`;
}

/** Case-insensitive name match, most people first. */
export function searchNodes(nodes: readonly ConstellationNode[], query: string, limit = 6): ConstellationNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return nodes.filter((n) => n.name.toLowerCase().includes(q)).sort(byPeople).slice(0, limit);
}
