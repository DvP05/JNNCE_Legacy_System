import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Marquee } from "@/components/ui/Marquee";
import { mockMatchMedia } from "./helpers";

const items = ["Infosys", "Bosch", "Wipro"];

describe("Marquee", () => {
  it("loops a duplicated list and the Pause button toggles aria-pressed + play state", () => {
    mockMatchMedia({ reduce: false });
    const { container } = render(<Marquee label="Where seniors work" items={items} />);
    const region = screen.getByRole("region", { name: "Where seniors work" });
    expect(region.querySelector("[aria-live='off']")).not.toBeNull();
    // one readable list + one inert, aria-hidden duplicate for the seamless loop
    const lists = container.querySelectorAll("ul");
    expect(lists).toHaveLength(2);
    expect(lists[1]).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    const track = container.querySelector("[data-marquee-track]") as HTMLElement;
    const pause = screen.getByRole("button", { name: "Pause" });
    expect(pause).toHaveAttribute("aria-pressed", "false");
    expect(track.style.animationPlayState).toBe("running");
    fireEvent.click(pause);
    expect(pause).toHaveAttribute("aria-pressed", "true");
    expect(track.style.animationPlayState).toBe("paused");
    fireEvent.click(pause);
    expect(pause).toHaveAttribute("aria-pressed", "false");
    expect(track.style.animationPlayState).toBe("running");
  });

  it("renders a static wrapped list under reduced motion", () => {
    mockMatchMedia({ reduce: true });
    const { container } = render(<Marquee label="Where seniors work" items={items} />);
    expect(container.querySelectorAll("ul")).toHaveLength(1);
    expect(container.querySelector("[data-marquee-track]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
});
