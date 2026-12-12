import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hdrs = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ toString: () => "" }),
  headers: async () => ({ get: (k: string) => hdrs.get(k) ?? null }),
}));

import { getCardForImage, serverFetch } from "@/lib/session";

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

describe("getCardForImage", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    hdrs.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("forwards X-Forwarded-For and returns the card", async () => {
    hdrs.set("x-forwarded-for", "203.0.113.7");
    fetchMock.mockResolvedValue(new Response('{"display_name":"A"}', { status: 200 }));
    expect(await getCardForImage("abc")).toEqual({ display_name: "A" });
    const sent = fetchMock.mock.calls[0][1].headers as Headers;
    expect(sent.get("x-forwarded-for")).toBe("203.0.113.7");
    expect(sent.has("cookie")).toBe(false);
  });

  it.each([404, 429, 500])("returns null on a %i instead of throwing", async (status) => {
    fetchMock.mockResolvedValue(new Response("{}", { status }));
    expect(await getCardForImage("abc")).toBeNull();
  });

  it("returns null when the API is unreachable", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    expect(await getCardForImage("abc")).toBeNull();
  });
});
