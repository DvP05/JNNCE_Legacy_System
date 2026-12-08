"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** 24h HH:MM in Asia/Kolkata (the college's clock). */
export function formatKolkataTime(d: Date): string {
  return fmt.format(d);
}

/** Mono "SHIVAMOGGA · 14:05" — live campus metadata, ticking on the minute. */
export function LiveMeta({ className }: { className?: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const tick = () => setNow(new Date());
    const toNextMinute = 60_000 - (Date.now() % 60_000);
    const timeout = setTimeout(() => {
      tick();
      interval = setInterval(tick, 60_000);
    }, toNextMinute);
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, []);

  const time = formatKolkataTime(now);
  return (
    <p
      className={cn(
        "font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted tabular-nums",
        className,
      )}
    >
      Shivamogga · <time suppressHydrationWarning>{time}</time>
    </p>
  );
}
