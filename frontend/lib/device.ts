"use client";

// Whether this device should get the Constellation as a list instead of the
// WebGL graph. Client-only (reads navigator / matchMedia / a canvas).

export type FallbackReason = "low-end" | "no-webgl" | "reduced-motion";

type Nav = { deviceMemory?: number; hardwareConcurrency?: number };

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** ≤2 GB memory or ≤4 cores. Missing values (e.g. no deviceMemory outside Chromium) don't count. */
export function isLowEndDevice(nav: Nav): boolean {
  const { deviceMemory: mem, hardwareConcurrency: cores } = nav;
  return (typeof mem === "number" && mem <= 2) || (typeof cores === "number" && cores <= 4);
}

let webgl: boolean | undefined;

/** sigma draws with WebGL2. Probed once per page (each probe would hold a GL context). */
function hasWebGL2(): boolean {
  if (webgl === undefined) {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      webgl = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia(REDUCED_MOTION).matches;
  } catch {
    return false;
  }
}

/** Why the graph should start as a list on this device, or null to draw it. */
export function graphFallback(): FallbackReason | null {
  if (isLowEndDevice(navigator as Nav)) return "low-end";
  if (!hasWebGL2()) return "no-webgl";
  if (reducedMotion()) return "reduced-motion";
  return null;
}

/** For useSyncExternalStore: the only input that changes live is the motion preference. */
export function subscribeGraphFallback(cb: () => void): () => void {
  let mql: MediaQueryList;
  try {
    mql = window.matchMedia(REDUCED_MOTION);
  } catch {
    return () => {};
  }
  mql.addEventListener?.("change", cb);
  return () => mql.removeEventListener?.("change", cb);
}
