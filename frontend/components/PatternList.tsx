import { ShareBar } from "@/components/ShareBar";
import { Card } from "@/components/ui/Card";
import type { PatternRow } from "@/lib/api";
import { cn } from "@/lib/utils";

/** One pattern family (Courses, Skills …) as a card of share bars. */
export function PatternList({
  title,
  rows,
  hidden = 0,
  as: Heading = "h2",
  className,
}: {
  title: string;
  rows: PatternRow[];
  hidden?: number;
  as?: "h2" | "h3";
  className?: string;
}) {
  if (rows.length === 0 && hidden <= 0) return null;
  return (
    <Card as="section" className={cn("space-y-5", className)}>
      <Heading
        className={cn(
          "break-words font-display font-bold tracking-[-0.02em] text-ink",
          Heading === "h2" ? "text-3xl" : "text-2xl",
          "leading-[0.95]",
        )}
      >
        {title}
      </Heading>
      {rows.length > 0 && (
        <ul className="space-y-4">
          {rows.map((r) => (
            <li key={r.key} className="min-w-0">
              <ShareBar label={r.name} people={r.people} share={r.share} />
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p className="border-t border-rule pt-4 text-sm text-ink-muted">
          {`+ ${hidden} more, each shared by fewer than 5 seniors`}
        </p>
      )}
    </Card>
  );
}
