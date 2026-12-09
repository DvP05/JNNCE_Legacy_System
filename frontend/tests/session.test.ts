import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hdrs = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ toString: () => "" }),
  headers: async () => ({ get: (k: string) => hdrs.get(k) ?? null }),
}));

import { serverFetch } from "@/lib/session";

describe("serverFetch X-Forwarded-For", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    hdrs.clear();
    fetchMock.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("forwards the incoming X-Forwarded-For to the API", async () => {
    hdrs.set("x-forwarded-for", "203.0.113.7");
    await serverFetch("/api/x");
    const sent = fetchMock.mock.calls[0][1].headers as Headers;
    expect(sent.get("x-forwarded-for")).toBe("203.0.113.7");
  });

  it("sends nothing when the header is missing", async () => {
    await serverFetch("/api/x");
    const sent = fetchMock.mock.calls[0][1].headers as Headers;
    expect(sent.has("x-forwarded-for")).toBe(false);
  });
});
