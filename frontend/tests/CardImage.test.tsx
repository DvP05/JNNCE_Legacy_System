import { beforeEach, describe, expect, it, vi } from "vitest";

const getCardForImage = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ getCardForImage }));
const ImageResponse = vi.hoisted(() =>
  vi.fn(function (this: { opts: unknown }, _el: unknown, opts: unknown) {
    this.opts = opts;
  }),
);
vi.mock("next/og", () => ({ ImageResponse }));

import Image from "@/app/card/[slug]/opengraph-image";

const params = { params: Promise.resolve({ slug: "abc123xyz0" }) };

beforeEach(() => {
  getCardForImage.mockReset();
  ImageResponse.mockClear();
});

describe("card share image", () => {
  it("answers 404 with no-store and noindex when there is no card to draw", async () => {
    getCardForImage.mockResolvedValue(null);
    const res = (await Image(params)) as Response;
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(ImageResponse).not.toHaveBeenCalled();
  });

  it("marks the drawn image noindex", async () => {
    getCardForImage.mockResolvedValue({
      display_name: "Asha K",
      batch_year: 2023,
      branch_short: "CSE (Data Science)",
      outcome_kind: "job",
      role_name: "Data Engineer",
      company_name: "Acme",
      program_name: null,
      juniors: null,
      slug: "abc123xyz0",
    });
    await Image(params);
    const opts = ImageResponse.mock.calls[0][1] as { headers: Record<string, string> };
    expect(opts.headers["X-Robots-Tag"]).toBe("noindex");
  });
});
