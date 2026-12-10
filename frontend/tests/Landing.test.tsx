import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleSummary, SearchHit } from "@/lib/api";
import { mockIntersectionObserver, mockMatchMedia } from "./ui/helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/session", () => ({
  getRoles: vi.fn(),
  getTopEntities: vi.fn(),
}));

import Home from "@/app/page";
import { getRoles, getTopEntities } from "@/lib/session";

const role = (key: string, name: string, people: number | null): RoleSummary => ({ key, name, people });
const company = (name: string, people: number | null): SearchHit => ({
  kind: "company",
  key: name.toLowerCase(),
  name,
  people,
  href: null,
});

const ROLES = [
  role("ml-engineer", "ML Engineer", 12),
  role("data-analyst", "Data Analyst", 7),
  role("devops-engineer", "DevOps Engineer", null),
];
const COMPANIES = ["Infosys", "Bosch", "Wipro", "Accenture"].map((n) => company(n, 6));

async function renderHome() {
  render(await Home());
}

describe("Landing — The Legacy Ledger", () => {
  beforeEach(() => {
    mockMatchMedia({ reduce: false });
    mockIntersectionObserver();
    vi.mocked(getRoles).mockReset().mockResolvedValue(ROLES);
    vi.mocked(getTopEntities).mockReset().mockResolvedValue(COMPANIES);
  });

  it("shows the hero eyebrow and the two-line headline", async () => {
    await renderHome();
    expect(screen.getByText("JNNCE · CSE (DATA SCIENCE) · THE LEGACY LEDGER")).toBeInTheDocument();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Learn from the seniors who walked it.");
    expect(within(h1).getByText("walked it.")).toHaveClass("text-path");
  });

  it("offers the two calls to action", async () => {
    await renderHome();
    expect(screen.getByRole("link", { name: "Find your Path Twins" })).toHaveAttribute("href", "/twins");
    expect(screen.getByRole("link", { name: "Explore roles" })).toHaveAttribute("href", "/roles");
  });

  it("numbers the ledger sections in order", async () => {
    await renderHome();
    for (const label of [
      "01 — What this is",
      "02 — How it works",
      "03 — Where seniors went",
      "04 — The roles",
      "05 — Our promise",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const step of ["Find your twins", "Read the paths", "Ask a senior's note"]) {
      expect(screen.getByRole("heading", { name: step })).toBeInTheDocument();
    }
  });

  it("lists top roles as ledger rows and handles null counts", async () => {
    await renderHome();
    const ml = screen.getByRole("link", { name: /ML Engineer/ });
    expect(ml).toHaveAttribute("href", "/roles/ml-engineer");
    expect(ml).toHaveTextContent("12");
    const devops = screen.getByRole("link", { name: /DevOps Engineer/ });
    expect(devops).toHaveTextContent("fewer than 5");
    expect(devops).not.toHaveTextContent(/null|seniors/);
  });

  it("never publishes a population total (RC5)", async () => {
    // The footer shows the local time; freeze it so its digits can't collide with the forbidden 19.
    // Only Date is faked: timers stay real so the async render isn't disturbed.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T08:07:00"));
    try {
      await renderHome();
    } finally {
      vi.useRealTimers();
    }
    // 12 + 7 = 19 counted seniors across listed roles must not appear anywhere.
    expect(document.body.textContent).not.toMatch(/\b19\b/);
  });

  it("shows the company marquee with a Pause control when ≥4 safe companies", async () => {
    await renderHome();
    expect(getTopEntities).toHaveBeenCalledWith("CSE", "company", 20);
    const region = screen.getByRole("region", { name: "Companies in seniors' files" });
    expect(within(region).getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(within(region).getAllByText("Bosch").length).toBeGreaterThan(0);
  });

  it("hides the marquee section when fewer than 4 companies have ≥5 people", async () => {
    vi.mocked(getTopEntities).mockResolvedValue([
      company("Infosys", 6),
      company("Bosch", 5),
      company("Wipro", 9),
      company("Tiny Co", null),
    ]);
    await renderHome();
    expect(screen.queryByRole("region", { name: "Companies in seniors' files" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Where seniors went/)).not.toBeInTheDocument();
    expect(screen.getByText("03 — The roles")).toBeInTheDocument();
    expect(screen.getByText("04 — Our promise")).toBeInTheDocument();
  });

  it("still renders when the API is unreachable", async () => {
    vi.mocked(getRoles).mockRejectedValue(new Error("down"));
    vi.mocked(getTopEntities).mockRejectedValue(new Error("down"));
    await renderHome();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/The roles/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore roles" })).toBeInTheDocument();
  });

  it("states the privacy promise", async () => {
    await renderHome();
    expect(
      screen.getByText(
        "We only show patterns shared by at least 5 seniors. Names appear only for people who chose to be named.",
      ),
    ).toBeInTheDocument();
  });
});
