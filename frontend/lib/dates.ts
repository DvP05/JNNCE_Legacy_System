// Dates are shown on the college's calendar (IST) so the server render and the
// browser agree on what "today" is, wherever either one runs.
const ZONE = "Asia/Kolkata";

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const long = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });

/** Whole calendar days from `iso` to `now` (0 = same day). */
export function daysAgo(iso: string, now: Date = new Date()): number {
  const a = Date.parse(dayKey.format(new Date(iso)));
  const b = Date.parse(dayKey.format(now));
  return Math.round((b - a) / 86_400_000);
}

/** "3 Dec 2026". */
export function formatDate(iso: string): string {
  return long.format(new Date(iso));
}

/** "today", "yesterday", "5 days ago", "3 weeks ago", else "on 3 Oct 2026". */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const d = daysAgo(iso, now);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  return `on ${formatDate(iso)}`;
}

/** "Discussed today", or "Last discussed 3 Dec 2026" / "Last discussed —". */
export function discussedLabel(iso: string | null, now: Date = new Date()): string {
  if (iso && daysAgo(iso, now) <= 0) return "Discussed today";
  return `Last discussed ${iso ? formatDate(iso) : "—"}`;
}
