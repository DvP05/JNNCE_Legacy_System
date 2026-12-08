"use client";

import { Fragment, useEffect, useState } from "react";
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
  // Callback ref via state: typed for both <p> and <blockquote> without a cast.
  const [el, setEl] = useState<HTMLElement | null>(null);
  const reduce = useReducedMotion();
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    if (reduce !== false) return;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setRevealed(words.length);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      // Already scrolled past (loaded mid-page or a fast fling): fully inked.
      if (r.bottom <= 0) {
        setRevealed(words.length);
        return;
      }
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
        if (entry && entry.boundingClientRect.bottom <= 0) setRevealed(words.length);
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
  }, [el, reduce, words.length]);

  const allInk = reduce === true;
  return (
    <Tag
      ref={setEl}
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
