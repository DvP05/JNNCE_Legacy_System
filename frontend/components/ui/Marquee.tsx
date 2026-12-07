"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/lib/motion";

/**
 * Company/logo marquee with a visible Pause toggle. The list is rendered twice
 * (second copy inert + aria-hidden) and translated -50% for a seamless loop.
 * Pauses on hover/focus-within; under reduced motion it is a static wrapped list.
 */
export function Marquee({
  items,
  label,
  durationSeconds = 40,
  className,
}: {
  items: ReadonlyArray<ReactNode>;
  label: string;
  durationSeconds?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const itemCls = "shrink-0 font-display text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl";

  if (reduce) {
    return (
      <section aria-label={label} className={cn("min-w-0", className)}>
        <ul className="flex flex-wrap gap-x-8 gap-y-3">
          {items.map((it, i) => (
            <li key={i} className={itemCls}>
              {it}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const list = (hidden: boolean) => (
    <ul
      className="flex shrink-0 items-center gap-12 pr-12"
      aria-hidden={hidden ? "true" : undefined}
      inert={hidden || undefined}
    >
      {items.map((it, i) => (
        <li key={i} className={itemCls}>
          {it}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label={label} className={cn("group min-w-0", className)}>
      <div className="flex justify-end">
        <button
          type="button"
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
          className="inline-flex min-h-11 items-center gap-2 rounded-md px-2.5 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted transition-colors duration-150 hover:text-ink aria-pressed:text-ink motion-reduce:transition-none"
        >
          <span aria-hidden="true" className="inline-flex gap-[3px]">
            <span className="h-2.5 w-[3px] bg-current" />
            <span className="h-2.5 w-[3px] bg-current" />
          </span>
          Pause
        </button>
      </div>
      <div aria-live="off" className="overflow-hidden">
        <div
          data-marquee-track
          className="flex w-max animate-marquee group-hover:[animation-play-state:paused!important] group-focus-within:[animation-play-state:paused!important]"
          style={{
            animationPlayState: paused ? "paused" : "running",
            ["--marquee-duration" as string]: `${durationSeconds}s`,
          }}
        >
          {list(false)}
          {list(true)}
        </div>
      </div>
    </section>
  );
}
