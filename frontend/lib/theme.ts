// Theme helpers shared by the pre-paint bootstrap (layout.tsx) and ThemeToggle.
// No "use client": layout.tsx (a server component) imports THEME_BOOTSTRAP.

export type ThemeMode = "system" | "light" | "dark";

export const THEME_KEY = "legacy-theme";
export const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];

export function readStoredMode(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "system";
  } catch {
    return "system";
  }
}

export function storeMode(mode: ThemeMode) {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // private mode / storage disabled: the choice just won't persist
  }
}

export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function applyMode(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && systemPrefersDark());
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

/**
 * Static, constant pre-paint bootstrap injected by app/layout.tsx. It contains
 * no user or request data, so dangerouslySetInnerHTML is safe for this one use
 * (scripts/check-slop.mjs whitelists exactly that line). It mirrors applyMode().
 */
export const THEME_BOOTSTRAP = `(function(){try{var m=localStorage.getItem("${THEME_KEY}");var d=m==="dark"||(m!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light"}catch(e){}})();`;
