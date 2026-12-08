"use client";

import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/** True when the user asked for reduced motion, or when we can't tell (no matchMedia). */
export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia(QUERY).matches;
  } catch {
    return true;
  }
}

/**
 * Reduced-motion preference, live. `null` until mounted (server render / first
 * paint), so components can pick a safe initial state; CSS media queries in
 * globals.css cover the pre-hydration frame.
 */
export function useReducedMotion(): boolean | null {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    setReduce(prefersReducedMotion());
    let mql: MediaQueryList | null = null;
    try {
      mql = window.matchMedia(QUERY);
    } catch {
      return;
    }
    const onChange = (e: MediaQueryListEvent) => setReduce(e.matches);
    mql.addEventListener?.("change", onChange);
    return () => mql?.removeEventListener?.("change", onChange);
  }, []);
  return reduce;
}
