"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/lib/motion";

/** A loose, hand-drawn-feeling S-curve across a 1200×240 box. */
export const DEFAULT_PATH =
  "M4 196 C 160 214, 250 120, 380 132 S 560 228, 700 168 S 880 32, 1010 62 S 1150 140, 1196 96";

const STROKE_PX = 3;

/**
 * The orange path line. Draws itself once (stroke-dashoffset 1 → 0 over ~1.1s,
 * ease-out) the first time it scrolls into view; static and fully drawn under
 * reduced motion. pathLength=1 normalises the dash maths.
 *
 * Note: vector-effect="non-scaling-stroke" is deliberately NOT used — Chromium
 * then applies dashes in screen space and ignores pathLength, so the draw-on
 * breaks. Instead the SVG scales uniformly and a ResizeObserver keeps the
 * stroke at 3 CSS px (one read per resize, none per frame).
 */
export function PathLine({
  d = DEFAULT_PATH,
  viewBox = "0 0 1200 240",
  className,
  ariaHidden = true,
}: {
  d?: string;
  viewBox?: string;
  className?: string;
  ariaHidden?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotion();
  const [drawn, setDrawn] = useState(false);
  const vbWidth = Number(viewBox.split(/[\s,]+/)[2]) || 1200;
  // Before measuring, assume ~900px rendered width (a typical desktop column).
  const [strokeWidth, setStrokeWidth] = useState(STROKE_PX * (vbWidth / 900));

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width;
      if (w) setStrokeWidth(STROKE_PX * (vbWidth / w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [vbWidth]);

  useEffect(() => {
    if (reduce === null) return;
    if (reduce || typeof IntersectionObserver === "undefined") {
      setDrawn(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDrawn(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduce]);

  const isStatic = reduce === true;
  return (
    <svg
      ref={ref}
      viewBox={viewBox}
      aria-hidden={ariaHidden ? "true" : undefined}
      focusable="false"
      className={cn("path-line block h-auto w-full overflow-visible", className)}
    >
      <path
        d={d}
        fill="none"
        stroke="var(--path)"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        data-drawn={drawn ? "true" : "false"}
        style={{
          strokeDasharray: 1,
          strokeDashoffset: drawn ? 0 : 1,
          ...(isStatic ? { transition: "none" } : null),
        }}
      />
    </svg>
  );
}
