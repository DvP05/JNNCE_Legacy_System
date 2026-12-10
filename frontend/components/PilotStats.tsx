import { Stat } from "@/components/ui/Stat";
import type { PilotStats as Stats } from "@/lib/api";

/** The pilot at a glance: thirteen counts, no names. Server-rendered; no client JS. */
export function PilotStats({ stats }: { stats: Stats }) {
  const items: [string, number][] = [
    ["Imported", stats.imported],
    ["Invited", stats.invited],
    ["Claimed", stats.claimed],
    ["Awaiting approval", stats.pending_claims],
    ["Public", stats.public_opt_ins],
    ["Alumni sign-ups", stats.signups_alumni],
    ["Student sign-ups", stats.signups_students],
    ["Active this week", stats.weekly_active],
    ["Path views (7 days)", stats.views_7d.pathway ?? 0],
    ["Twins searches (7 days)", stats.views_7d.twins ?? 0],
    ["Students with a target", stats.students_with_target],
    ["Students sharing", stats.students_sharing],
    ["Discussions (30 days)", stats.discussions_30d],
  ];
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 border-l border-t border-rule sm:grid-cols-3 lg:grid-cols-5">
        {items.map(([label, value]) => (
          <li key={label} className="min-w-0 border-b border-r border-rule bg-card p-4">
            <Stat size="sm" value={value.toLocaleString("en-IN")} label={label} />
          </li>
        ))}
      </ul>
      {stats.signups_no_profile > 0 && (
        <p className="text-sm text-ink-muted">
          {stats.signups_no_profile.toLocaleString("en-IN")} signed in but haven&apos;t made a
          profile yet.
        </p>
      )}
    </div>
  );
}
