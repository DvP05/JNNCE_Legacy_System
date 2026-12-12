// Server-only: imports next/headers. Never import this from a client component.
// (The `server-only` package is not installed; this comment is the guard.)
import { cookies, headers as requestHeaders } from "next/headers";
import {
  ApiError,
  type CardOut,
  parseError,
  type Me,
  type PathwayResult,
  type EntityKind,
  type ConstellationResult,
  type RiverResult,
  type RoleSummary,
  type SearchHit,
} from "@/lib/api";
import { PILOT_BRANCH } from "@/lib/branches";

const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:8000";

export async function serverFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const cookie = (await cookies()).toString();
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("cookie", cookie);
  // Rate limits key on the visitor's address. Caddy overwrites X-Forwarded-For with the real
  // peer, so pass it on; otherwise every server-rendered call would share this container's IP.
  const forwarded = (await requestHeaders()).get("x-forwarded-for");
  if (forwarded) headers.set("x-forwarded-for", forwarded);
  const res = await fetch(`${API_ORIGIN}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as T;
}

export function getRoles(branch: string): Promise<RoleSummary[]> {
  return serverFetch(`/api/branches/${encodeURIComponent(branch)}/roles`);
}

/** Safe entities of one kind, most-referenced first (people desc, name asc). */
export function getTopEntities(
  branch: string,
  kind: EntityKind,
  limit = 20,
): Promise<SearchHit[]> {
  const qs = new URLSearchParams({ kind, limit: String(limit) });
  return serverFetch(
    `/api/branches/${encodeURIComponent(branch)}/top-entities?${qs}`,
  );
}

export function getPathway(
  branch: string,
  role: string,
  verifiedOnly = false,
): Promise<PathwayResult> {
  const qs = verifiedOnly ? "?verified_only=true" : "";
  return serverFetch(
    `/api/branches/${encodeURIComponent(branch)}/roles/${encodeURIComponent(role)}/pathway${qs}`,
  );
}

/** The branch River of Paths; roleKey marks that role's node for highlighting. */
export function getRiver(branch: string, roleKey?: string): Promise<RiverResult> {
  const qs = roleKey ? `?${new URLSearchParams({ role_key: roleKey })}` : "";
  return serverFetch(`/api/branches/${encodeURIComponent(branch)}/river${qs}`);
}

/** The branch Legacy Constellation (404 on an unknown branch). */
export function getConstellation(branch: string): Promise<ConstellationResult> {
  return serverFetch(`/api/branches/${encodeURIComponent(branch)}/constellation`);
}

/** The signed-in user, or null when signed out (401). Other errors propagate. */
export async function getMe(): Promise<Me | null> {
  try {
    return await serverFetch<Me>("/api/me");
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    throw e;
  }
}

/** Safe-vocabulary search for the /search page (q already trimmed, 2-60 chars). */
export function searchEntities(q: string, limit = 50): Promise<SearchHit[]> {
  const qs = new URLSearchParams({ q, branch_code: PILOT_BRANCH.code, limit: String(limit) });
  return serverFetch(`/api/search?${qs}`);
}

/** The public card behind a slug (404 when unknown, ineligible or turned off). Never cached. */
export function getCard(slug: string): Promise<CardOut> {
  return serverFetch(`/api/cards/${encodeURIComponent(slug)}`, { cache: "no-store" });
}

/**
 * Same card for the share image, or null when there is none to draw: unknown (404), rate
 * limited (429) or the API failing. No cookies; the visitor's address is forwarded so the
 * rate limit counts them and not this server. A turned-off card's image can linger at most
 * one revalidate hour.
 */
export async function getCardForImage(slug: string): Promise<CardOut | null> {
  const headers = new Headers();
  const forwarded = (await requestHeaders()).get("x-forwarded-for");
  if (forwarded) headers.set("x-forwarded-for", forwarded);
  try {
    const res = await fetch(`${API_ORIGIN}/api/cards/${encodeURIComponent(slug)}`, {
      headers,
      next: { revalidate: 3600 },
    });
    if (res.status !== 200) return null;
    return (await res.json()) as CardOut;
  } catch {
    return null;
  }
}
