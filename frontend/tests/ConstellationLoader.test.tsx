import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { ConstellationLoader } from "@/components/ConstellationLoader";
import type { FallbackReason } from "@/lib/device";
import { constellation } from "./fixtures/constellation";

const device = vi.hoisted(() => ({ reason: null as FallbackReason | null }));
vi.mock("@/lib/device", () => ({
  graphFallback: () => device.reason,
  subscribeGraphFallback: () => () => {},
}));
// The real graph is a client-only dynamic chunk (sigma/WebGL); stand it in.
vi.mock("next/dynamic", () => ({
  default: () =>
    function GraphStub() {
      return <div data-testid="constellation-graph" />;
    },
}));

afterEach(() => {
  device.reason = null;
});

describe("ConstellationLoader", () => {
  it("draws the graph on a capable device", () => {
    render(<ConstellationLoader data={constellation} />);
    expect(screen.getByTestId("constellation-graph")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Roles" })).toBeNull();
  });

  it.each<[FallbackReason, RegExp]>([
    ["low-end", /lighter on this device/],
    ["no-webgl", /can't draw the graph/],
    ["reduced-motion", /reduced motion/],
  ])("falls back to the list when the device reports %s", (reason, why) => {
    device.reason = reason;
    render(<ConstellationLoader data={constellation} />);
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
  });

  it("the user can still switch between list and graph", () => {
    device.reason = "low-end";
    render(<ConstellationLoader data={constellation} />);
    fireEvent.click(screen.getByRole("button", { name: "View as graph" }));
    expect(screen.getByTestId("constellation-graph")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View as list" }));
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
  });

  it("shows a legend of the five kinds", () => {
    render(<ConstellationLoader data={constellation} />);
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(legend.textContent).toBe("RoleCourseSkillCompanyProject area");
  });

  it("footnotes the hidden connections, only when there are some", () => {
    const { rerender } = render(<ConstellationLoader data={constellation} />);
    expect(screen.getByText("12 smaller connections hidden to protect privacy")).toBeInTheDocument();
    rerender(<ConstellationLoader data={{ ...constellation, hidden_edges: 0 }} />);
    expect(screen.queryByText(/hidden to protect privacy/)).toBeNull();
  });

  it("suppressed: the notice, no graph or list", () => {
    render(<ConstellationLoader data={{ ...constellation, nodes: [], edges: [], hidden_edges: 0, suppressed: true }} />);
    expect(screen.getByRole("heading", { name: "Patterns held back." })).toBeInTheDocument();
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.queryByRole("button", { name: /View as/ })).toBeNull();
  });
});
