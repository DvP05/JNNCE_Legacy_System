import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getCard = vi.hoisted(() => vi.fn());
const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/session", () => ({ getCard }));

import CardPage, { generateMetadata } from "@/app/card/[slug]/page";
import { ApiError, type CardOut } from "@/lib/api";

const job: CardOut = {
  display_name: "Asha K",
  batch_year: 2023,
  branch_short: "CSE (Data Science)",
  outcome_kind: "job",
  role_name: "Data Engineer",
  company_name: "Acme",
  program_name: null,
  juniors: 7,
  slug: "abc123xyz0",
};
const params = (slug = "abc123xyz0") => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  getCard.mockReset().mockResolvedValue(job);
  notFound.mockClear();
});

describe("card page", () => {
  it("shows the name, class line, outcome, juniors line and tagline", async () => {
    render(await CardPage(params()));
    expect(screen.getByRole("heading", { level: 1, name: "Asha K" })).toBeInTheDocument();
    expect(screen.getByText("Class of 2023 · CSE (Data Science)")).toBeInTheDocument();
    expect(screen.getByText("Data Engineer at Acme")).toBeInTheDocument();
    expect(screen.getByText("7 juniors are aiming for Data Engineer")).toBeInTheDocument();
    expect(screen.getByText("Walked it first. Juniors are following.")).toBeInTheDocument();
    expect(getCard).toHaveBeenCalledWith("abc123xyz0");
  });

  it("leaves the juniors line out when there is none", async () => {
    getCard.mockResolvedValue({ ...job, juniors: null });
    render(await CardPage(params()));
    expect(screen.queryByText(/juniors are aiming/)).toBeNull();
  });

  it("words a higher-studies card", async () => {
    getCard.mockResolvedValue({
      ...job,
      outcome_kind: "higher_study",
      role_name: null,
      company_name: null,
      program_name: "MS CS, TU Munich",
      juniors: null,
    });
    render(await CardPage(params()));
    expect(screen.getByText("Higher studies — MS CS, TU Munich")).toBeInTheDocument();
  });

  it("calls notFound on a 404", async () => {
    getCard.mockRejectedValue(new ApiError(404, "Card not found."));
    await expect(CardPage(params("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("shows a calm message on 429, with a generic title", async () => {
    getCard.mockRejectedValue(new ApiError(429, "Too many requests."));
    render(await CardPage(params()));
    expect(screen.getByText("This card is busy right now. Try again in a minute.")).toBeInTheDocument();
    expect(notFound).not.toHaveBeenCalled();
    const md = await generateMetadata(params());
    expect(md.title).toBe("JNNCE Legacy card");
  });

  it("rethrows any other failure", async () => {
    getCard.mockRejectedValue(new ApiError(500, "boom"));
    await expect(CardPage(params())).rejects.toThrow("boom");
    expect(notFound).not.toHaveBeenCalled();
  });

  it("sets og:title and og:description from the card, and stays out of search engines", async () => {
    const md = await generateMetadata(params());
    expect(md.openGraph?.title).toBe("Asha K · JNNCE Legacy");
    expect(md.openGraph?.description).toBe("Data Engineer at Acme");
    expect(md.title).toBe("Asha K · JNNCE Legacy");
    expect(md.description).toBe("Data Engineer at Acme");
    expect(md.robots).toEqual({ index: false, follow: false });
  });

  it("gives a plain title for an unknown card", async () => {
    getCard.mockRejectedValue(new ApiError(404, "Card not found."));
    const md = await generateMetadata(params("nope"));
    expect(md.title).toBe("Card not found · JNNCE Legacy");
  });
});
