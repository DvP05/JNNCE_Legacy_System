import { ShareBar } from "@/components/ShareBar";
import type { PatternRow } from "@/lib/api";

export function PatternList({
  title,
  rows,
  hidden = 0,
  as: Heading = "h2",
}: {
  title: string;
  rows: PatternRow[];
  hidden?: number;
  as?: "h2" | "h3";
}) {
  if (rows.length === 0 && hidden <= 0) return null;
  const cls =
    Heading === "h2" ? "text-lg font-semibold" : "text-base font-medium";
  return (
    <section className="min-w-0">
      <Heading className={cls}>{title}</Heading>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-3">
          {rows.map((r) => (
            <li key={r.key} className="min-w-0">
              <div className="break-words text-sm font-medium">{r.name}</div>
              <ShareBar people={r.people} share={r.share} />
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          {`+ ${hidden} more, each shared by fewer than 5 seniors`}
        </p>
      )}
    </section>
  );
}
