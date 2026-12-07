"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Reads `#token=` from the URL fragment once, then strips it from the address bar so it
 * never lingers in history or Referer. Returns null until read, "" when absent.
 * The ref guard keeps this safe under StrictMode's double-invoked effects.
 */
export function useFragmentToken(): string | null {
  const [token, setToken] = useState<string | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setToken(params.get("token") ?? "");
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }, []);
  return token;
}
