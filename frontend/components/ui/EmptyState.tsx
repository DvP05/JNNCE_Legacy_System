import { Button } from "./Button";

type Action = { label: string; href: string } | { label: string; onClick: () => void };

/** One display line, one sentence, one verb-first action. No illustrations. */
export function EmptyState({
  title,
  body,
  action,
  headingLevel = 2,
}: {
  title: string;
  body: string;
  action?: Action;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 3 ? "h3" : "h2";
  return (
    <div className="min-w-0 space-y-3 border-t border-rule py-10">
      <H className="font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">{title}</H>
      <p className="max-w-[55ch] text-ink-muted">{body}</p>
      {action &&
        ("href" in action ? (
          <Button href={action.href}>{action.label}</Button>
        ) : (
          <Button onClick={action.onClick}>{action.label}</Button>
        ))}
    </div>
  );
}
