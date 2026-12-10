"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CheckMark } from "@/components/ui/CheckMark";
import { FormError } from "@/components/ui/FormError";
import {
  ApiError,
  addRoadmapStep,
  errorMessage,
  listRoadmap,
  type GapItem,
  type GapList,
  type GapRadarResult,
  type RoadmapStep,
} from "@/lib/api";

const ALREADY = "Already in your roadmap.";

const markText = "inline-flex min-h-11 items-center gap-2 text-sm font-medium";

/** The proctor's marks: what the student has, and what they've planned. */
function ReadOnlyMark({ item }: { item: GapItem }) {
  if (item.has) {
    return (
      <span className={`${markText} text-ink`}>
        <CheckMark className="size-4 shrink-0 text-chart-3" />
        Has this
      </span>
    );
  }
  if (item.in_roadmap) {
    return (
      <span className={`${markText} text-ink-muted`}>
        <CheckMark />
        In their roadmap
      </span>
    );
  }
  return null;
}

/** Rows shown per list before "Show all". */
const PER_LIST = 5;

/** The role page's list names, in its order. */
export const GAP_LISTS: ReadonlyArray<{ list: GapList; title: string; kind: string }> = [
  { list: "courses", title: "Courses", kind: "course" },
  { list: "internships", title: "Internships", kind: "internship" },
  { list: "skills", title: "Skills", kind: "skill" },
  { list: "project_domains", title: "Project domains", kind: "project_domain" },
];

/** "62% of seniors who became Software Engineer had DBMS." — a share of seniors, never a score. */
export function gapSentence(item: Pick<GapItem, "share" | "name">, role: string): string {
  return `${Math.round(item.share * 100)}% of seniors who became ${role} had ${item.name}.`;
}

/**
 * The target role's page rows, grouped as on the role page. Rows the student
 * has carry a tick; the rest can go into the roadmap. `roadmapIds` (entity ids
 * already in the roadmap) overrides the rows' own in_roadmap when the parent
 * keeps the roadmap. `readOnly` is the proctor's view: the same rows, marked
 * "Has this" / "In their roadmap", with nothing to press.
 */
export function GapRadar({
  radar,
  pending = false,
  roadmapIds,
  onAdded,
  onRoadmapRefreshed,
  readOnly = false,
}: {
  radar: GapRadarResult;
  readOnly?: boolean;
  pending?: boolean;
  roadmapIds?: ReadonlyArray<number | null>;
  onAdded?: (step: RoadmapStep) => void;
  /** After a 409 (added elsewhere, e.g. another tab): the roadmap as the server has it. */
  onRoadmapRefreshed?: (steps: RoadmapStep[]) => void;
}) {
  const [added, setAdded] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alreadyThere, setAlreadyThere] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<GapList>>(new Set());

  if (!radar.available) {
    return radar.notice ? (
      <Card>
        <p className="max-w-[60ch] text-ink">{radar.notice}</p>
      </Card>
    ) : null;
  }

  const role = radar.target_role_name ?? "this role";
  const inRoadmap = (i: GapItem) =>
    roadmapIds
      ? roadmapIds.includes(i.entity_id) || alreadyThere.has(i.entity_id)
      : i.in_roadmap || added.has(i.entity_id);

  async function add(item: GapItem, kind: string) {
    setBusy(item.entity_id);
    setError(null);
    try {
      const step = await addRoadmapStep({ title: item.name, entity_id: item.entity_id, kind });
      setAdded((s) => new Set(s).add(item.entity_id));
      onAdded?.(step);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.detail === ALREADY) {
        // Already there (another tab, or a double tap): show it as added, not as an error.
        setAdded((s) => new Set(s).add(item.entity_id));
        setAlreadyThere((s) => new Set(s).add(item.entity_id));
        if (onRoadmapRefreshed) await listRoadmap().then(onRoadmapRefreshed, () => {});
      } else {
        setError(errorMessage(e, "Couldn't add this — try again."));
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <FormError>{error}</FormError>
      {GAP_LISTS.map(({ list, title, kind }) => {
        const all = radar.items.filter((i) => i.list === list);
        if (all.length === 0) return null;
        const expanded = open.has(list);
        const rows = expanded ? all : all.slice(0, PER_LIST);
        return (
          <Card as="section" key={list} className="space-y-1">
            <h4 className="font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">
              {title}
            </h4>
            <ul>
              {rows.map((i) => {
                const pct = Math.round(i.share * 100);
                const there = inRoadmap(i);
                return (
                  <li
                    key={i.key}
                    className="flex min-w-0 flex-col gap-3 border-b border-rule py-4 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="break-words text-ink">{gapSentence(i, role)}</p>
                      <div aria-hidden="true" className="h-1 w-full max-w-sm overflow-hidden rounded-[2px] bg-paper-deep">
                        <div className="h-full rounded-[2px] bg-path" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="shrink-0">
                      {readOnly ? (
                        <ReadOnlyMark item={i} />
                      ) : i.has ? (
                        <span className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
                          <CheckMark className="size-4 shrink-0 text-chart-3" />
                          You have this
                        </span>
                      ) : there ? (
                        <Button
                          variant="ghost"
                          disabled
                          aria-label={`In your roadmap: ${i.name}`}
                          className="w-full justify-start px-0 text-ink-muted disabled:opacity-100 sm:w-auto"
                        >
                          <CheckMark />
                          In your roadmap
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={pending || busy !== null}
                          onClick={() => add(i, kind)}
                          aria-label={`Add to my roadmap: ${i.name}`}
                          className="w-full sm:w-auto"
                        >
                          Add to my roadmap
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {all.length > PER_LIST && (
              <Button
                variant="ghost"
                aria-expanded={expanded}
                onClick={() =>
                  setOpen((o) => {
                    const n = new Set(o);
                    if (expanded) n.delete(list);
                    else n.add(list);
                    return n;
                  })
                }
                className="-ml-3 mt-2"
              >
                {expanded ? "Show fewer" : `Show all ${all.length} ${title.toLowerCase()}`}
              </Button>
            )}
          </Card>
        );
      })}
    </div>
  );
}
