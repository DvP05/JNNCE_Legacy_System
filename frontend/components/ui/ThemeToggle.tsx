"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { THEME_MODES, applyMode, readStoredMode, storeMode, type ThemeMode } from "@/lib/theme";

const LABEL: Record<ThemeMode, string> = { system: "System", light: "Light", dark: "Dark" };

/** Cycles system → light → dark. The pre-paint bootstrap in layout.tsx applies the stored mode. */
/**
 * `compact`: below 1024px the "Theme:" prefix is visually hidden (it stays in the
 * accessible name, so the name still contains the visible word).
 */
export function ThemeToggle({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<ThemeMode>("system");
  // Empty until the user changes the theme, so nothing is announced on load.
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const stored = readStoredMode();
    setMode(stored);
    // Re-assert what the bootstrap applied: if React ever re-renders <html> on the client
    // (hydration recovery, a dev full remount) its class is reset and `dark` would be lost.
    applyMode(stored);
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
    setAnnouncement(`Theme: ${LABEL[next]}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={cycle}
        className={cn(
          "inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted",
          "transition-colors duration-150 hover:bg-paper-deep hover:text-ink motion-reduce:transition-none",
          className,
        )}
      >
        <span className={compact ? "max-lg:sr-only" : undefined}>Theme:</span>{" "}
        <span className="text-ink">{LABEL[mode]}</span>
      </button>
      {/* Polite live region (same announcement semantics as role="status"). No status
          role on purpose: it renders on every page, and a page-wide extra status
          landmark would collide with the forms' own status messages (and e2e's
          strict getByRole("status") selectors). */}
      <span data-theme-announcer aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </span>
    </>
  );
}
