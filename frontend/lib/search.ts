// Shared by the header search, the reusable Autocomplete and the /search page.
import type { SearchHit } from "@/lib/api";

/** Fewer characters than this never reach the API. */
export const MIN_QUERY = 2;
/** Typing pause before a request. */
export const DEBOUNCE_MS = 200;

/** Where a hit leads: a role's own page (the API's href), anything else its Constellation node. */
export function hitHref(hit: SearchHit): string {
  return hit.href ?? `/explore#node=${hit.kind}:${encodeURIComponent(hit.key)}`;
}

/** The API sends null below K: never a number then. */
export function peopleLabel(people: number | null): string {
  if (people === null) return "fewer than 5";
  return people === 1 ? "1 senior" : `${people} seniors`;
}

/** "#node=<kind>:<key>" → "<kind>:<key>" (the Constellation node id), else null. */
export function nodeFromHash(hash: string): string | null {
  const m = /^#node=(.+)$/.exec(hash);
  if (!m) return null;
  try {
    const id = decodeURIComponent(m[1]);
    return id.includes(":") ? id : null;
  } catch {
    return null;
  }
}
