"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import type { EventOut } from "@/lib/api";
import { eventLabel, eventSummary, groupEvents } from "@/lib/timeline";

/** The timeline as ledger rows grouped by semester, then outcomes. Delete needs an inline confirm. */
export function EventList({
  events,
  busy,
  onEdit,
  onDelete,
}: {
  events: EventOut[];
  busy: boolean;
  onEdit: (e: EventOut) => void;
  onDelete: (id: number) => void;
}) {
  // One row armed at a time.
  const [armed, setArmed] = useState<number | null>(null);
  const groups = groupEvents(events);

  if (groups.length === 0) {
    return (
      <p className="text-ink-muted">
        Nothing on your timeline yet. Add your first course, project or outcome below.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.title} className="min-w-0">
          <h3 className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
            {g.title}
          </h3>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {g.items.map((ev) => {
              const label = eventLabel(ev);
              return (
                <li key={ev.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="break-words font-medium text-ink">{label}</p>
                    <p className="break-words text-sm text-ink-muted">{eventSummary(ev)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setArmed(null);
                        onEdit(ev);
                      }}
                      aria-label={`Edit ${label}`}
                    >
                      Edit
                    </Button>
                    <InlineConfirm
                      subject={label}
                      armed={armed === ev.id}
                      disabled={busy}
                      onArm={() => setArmed(ev.id)}
                      onCancel={() => setArmed(null)}
                      onConfirm={() => {
                        setArmed(null);
                        onDelete(ev.id);
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
