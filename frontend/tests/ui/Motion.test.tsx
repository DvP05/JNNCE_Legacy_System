import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { PathLine } from "@/components/ui/PathLine";
import { RevealText } from "@/components/ui/RevealText";
import { mockIntersectionObserver, mockMatchMedia } from "./helpers";

const TEXT = "Every senior left a path. We wrote them down so you can follow one.";

describe("RevealText", () => {
  beforeEach(() => mockIntersectionObserver());

  it("renders one readable paragraph of inline word spans", () => {
    mockMatchMedia({ reduce: false });
    render(<RevealText text={TEXT} />);
    const p = screen.getByText((_, el) => el?.tagName === "P" && el.textContent === TEXT);
    const words = p.querySelectorAll("span[data-word]");
    expect(words).toHaveLength(TEXT.split(" ").length);
    words.forEach((w) => expect(w).not.toHaveAttribute("aria-hidden"));
  });

  it("is fully inked under reduced motion", () => {
    mockMatchMedia({ reduce: true });
    render(<RevealText text={TEXT} />);
    const words = Array.from(document.querySelectorAll("span[data-word]"));
    expect(words.length).toBeGreaterThan(0);
    words.forEach((w) => {
      expect(w.className).toMatch(/\btext-ink\b/);
      expect(w.className).not.toMatch(/text-ink-muted/);
    });
  });

  it("is fully inked once the paragraph is already above the viewport", () => {
    const ios = mockIntersectionObserver();
    mockMatchMedia({ reduce: false });
    render(<RevealText text={TEXT} />);
    const io = ios[ios.length - 1];
    act(() => {
      io.cb(
        [{ isIntersecting: false, target: io.targets[0], boundingClientRect: { top: -900, bottom: -400 } } as unknown as IntersectionObserverEntry],
        io as unknown as IntersectionObserver,
      );
    });
    document.querySelectorAll("span[data-word]").forEach((w) => expect(w.className).not.toMatch(/text-ink-muted/));
  });

  it("starts muted when motion is allowed", () => {
    mockMatchMedia({ reduce: false });
    render(<RevealText text={TEXT} />);
    const first = document.querySelector("span[data-word]")!;
    expect(first.className).toMatch(/text-ink-muted/);
  });
});

describe("PathLine", () => {
  it("is drawn and static under reduced motion", () => {
    mockIntersectionObserver();
    mockMatchMedia({ reduce: true });
    const { container } = render(<PathLine />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    const path = svg.querySelector("path")!;
    expect(path).toHaveAttribute("data-drawn", "true");
    expect(path.style.strokeDashoffset).toBe("0");
    expect(path.style.transition).toBe("none");
  });

  it("waits off-screen, then draws once when scrolled into view", () => {
    const ios = mockIntersectionObserver();
    mockMatchMedia({ reduce: false });
    const { container } = render(<PathLine d="M0 10 C 50 0, 100 20, 200 10" />);
    const path = container.querySelector("path")!;
    expect(path).toHaveAttribute("d", "M0 10 C 50 0, 100 20, 200 10");
    expect(path).toHaveAttribute("data-drawn", "false");
    expect(path.style.strokeDashoffset).toBe("1");
    const io = ios[ios.length - 1];
    act(() => {
      io.cb([{ isIntersecting: true, target: io.targets[0] } as unknown as IntersectionObserverEntry], io as unknown as IntersectionObserver);
    });
    expect(path).toHaveAttribute("data-drawn", "true");
    expect(path.style.strokeDashoffset).toBe("0");
  });
});
