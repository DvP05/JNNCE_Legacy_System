"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/lib/motion";

/**
 * Scroll-filled manifesto: words go ink-muted → ink as the paragraph moves up
 * the viewport. One paragraph, inline spans (screen readers read it normally).
 * Only the paragraph's rect is read, at most once per animation frame, and only
 * while it intersects the viewport. Reduced motion → fully inked, no listeners.
 */
export function RevealText({
  text,
  className,
  as: Tag = "p",
}: {
  text: string;
  className?: string;
  as?: "p" | "blockquote";
}) {
  const words = text.trim().split(/\s+/);
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    if (reduce !== false) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setRevealed(words.length);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      // 0 when the top enters at 85% of the viewport; 1 when the bottom reaches 50%.
      const p = (vh * 0.85 - r.top) / (r.height + vh * 0.35);
      const clamped = Math.min(1, Math.max(0, p));
      setRevealed(Math.round(clamped * words.length));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        onScroll();
      } else {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reduce, words.length]);

  const allInk = reduce === true;
  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={cn("font-display text-3xl font-bold leading-[1.1] tracking-[-0.02em] sm:text-5xl", className)}
    >
      {words.map((w, i) => (
        <Fragment key={i}>
          <span
            data-word
            className={cn(
              "transition-colors duration-200 motion-reduce:transition-none",
              allInk || i < revealed ? "text-ink" : "text-ink-muted",
            )}
          >
            {w}
          </span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </Tag>
  );
}
