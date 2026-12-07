import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveMeta, formatKolkataTime } from "@/components/ui/LiveMeta";

describe("LiveMeta", () => {
  afterEach(() => vi.useRealTimers());

  it("formats Asia/Kolkata time as 24h HH:MM", () => {
    // 08:35 UTC = 14:05 IST (+05:30)
    expect(formatKolkataTime(new Date("2026-12-08T08:35:00Z"))).toBe("14:05");
    // crosses midnight: 19:00 UTC = 00:30 IST next day
    expect(formatKolkataTime(new Date("2026-12-08T19:00:00Z"))).toBe("00:30");
  });

  it("renders the place and the current Kolkata time, and ticks each minute", () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-08T08:35:30Z"));
    render(<LiveMeta />);
    const el = screen.getByText(/Shivamogga/);
    expect(el).toHaveTextContent("Shivamogga · 14:05");
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(el).toHaveTextContent("Shivamogga · 14:06");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(el).toHaveTextContent("Shivamogga · 14:07");
  });
});
