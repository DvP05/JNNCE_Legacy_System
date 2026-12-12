import { CARD_TAGLINE, classLine, juniorsLine, outcomeLine } from "@/lib/card";
import type { CardOut } from "@/lib/api";
import { cn } from "@/lib/utils";

/** The Legacy Card itself: a ledger entry, paper and ink, one path-orange rule. */
export function CardFace({ card, as: Name = "h2", className }: { card: CardOut; as?: "h1" | "h2"; className?: string }) {
  const juniors = juniorsLine(card);
  return (
    <article className={cn("min-w-0 rounded-lg border border-rule bg-card p-6 text-ink sm:p-8", className)}>
      <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">JNNCE Legacy</p>
      <Name className="mt-4 break-words font-display text-4xl font-bold leading-[0.95] tracking-[-0.02em] sm:text-5xl">
        {card.display_name}
      </Name>
      <p className="mt-3 font-mono text-sm text-ink-muted">{classLine(card)}</p>
      <div aria-hidden="true" className="my-6 h-[3px] w-16 bg-path" />
      <p className="break-words text-xl font-medium sm:text-2xl">{outcomeLine(card)}</p>
      {juniors && <p className="mt-2 text-base text-ink-muted">{juniors}</p>}
      <p className="mt-8 text-sm font-medium">{CARD_TAGLINE}</p>
    </article>
  );
}
