"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { THEME_MODES, applyMode, readStoredMode, storeMode, type ThemeMode } from "@/lib/theme";

const LABEL: Record<ThemeMode, string> = { system: "System", light: "Light", dark: "Dark" };

/** Cycles system → light → dark. The pre-paint bootstrap in layout.tsx applies the stored mode. */
export function ThemeToggle({ className }: { className?: string }) {
  const [mode, setMode] = useState<ThemeMode>("system");

  useEffect(() => {
    setMode(readStoredMode());
  }, []);

  // In system mode, follow live OS changes.
  useEffect(() => {
    if (mode !== "system") return;
    let mql: MediaQueryList;
    try {
      mql = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const onChange = () => applyMode("system");
    mql.addEventListener?.("change", onChange);
    return () => mql.removeEventListener?.("change", onChange);
  }, [mode]);

  function cycle() {
    const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length];
    setMode(next);
    storeMode(next);
    applyMode(next);
  }

  return (
    <button
      type="button"
      onClick={cycle}
      className={cn(
        "inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted",
        "transition-colors duration-150 hover:bg-paper-deep hover:text-ink motion-reduce:transition-none",
        className,
      )}
    >
      <span>Theme:</span> <span className="text-ink">{LABEL[mode]}</span>
    </button>
  );
}
