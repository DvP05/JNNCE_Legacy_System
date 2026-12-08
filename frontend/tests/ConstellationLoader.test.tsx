import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { ConstellationLoader } from "@/components/ConstellationLoader";
import type { FallbackReason } from "@/lib/device";
import { constellation } from "./fixtures/constellation";

const device = vi.hoisted(() => ({
  reason: null as FallbackReason | null,
  // How the stand-in graph behaves: draws, its chunk fails to load, or the renderer reports a failure.
  graph: "ok" as "ok" | "reject" | "fail",
  onFail: undefined as undefined | ((e?: unknown) => void),
  focusId: undefined as string | null | undefined,
}));
vi.mock("@/lib/device", () => ({
  graphFallback: () => device.reason,
  subscribeGraphFallback: () => () => {},
}));
// The real graph is a client-only dynamic chunk (sigma/WebGL); stand it in with
// a lazy component, so a rejected import reaches the loader the way it would.
vi.mock("next/dynamic", async () => {
  const React = await import("react");
  function Graph({ onFail, focusId }: { onFail?: (e?: unknown) => void; focusId?: string | null }) {
    device.onFail = onFail;
    device.focusId = focusId;
    return <div data-testid="constellation-graph" />;
  }
  return {
    default: () =>
      function GraphStub(props: { onFail?: (e?: unknown) => void; focusId?: string | null }) {
        const Lazy = React.useMemo(
          () =>
            React.lazy(async () => {
              if (device.graph === "reject") throw new Error("ChunkLoadError: Loading chunk failed");
              return { default: Graph };
            }),
          [],
        );
        return (
          <React.Suspense fallback={null}>
            <Lazy {...props} />
          </React.Suspense>
        );
      },
  };
});

afterEach(() => {
  device.reason = null;
  device.graph = "ok";
  device.onFail = undefined;
  device.focusId = undefined;
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

describe("ConstellationLoader", () => {
  it("draws the graph on a capable device", async () => {
    render(<ConstellationLoader data={constellation} />);
    expect(await screen.findByTestId("constellation-graph")).toBeInTheDocument();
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

  it("the user can still switch between list and graph", async () => {
    device.reason = "low-end";
    render(<ConstellationLoader data={constellation} />);
    fireEvent.click(screen.getByRole("button", { name: "View as graph" }));
    expect(await screen.findByTestId("constellation-graph")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View as list" }));
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
  });

  it("?view=list (initialMode) starts as the list on a capable device, and the toggle still works", async () => {
    render(<ConstellationLoader data={constellation} initialMode="list" />);
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
    expect(screen.queryByText(/Showing the list/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View as graph" }));
    expect(await screen.findByTestId("constellation-graph")).toBeInTheDocument();
  });

  it("the graph's chunk fails to load: the list and a reload offer, not the error page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {}); // React reports the caught error
    device.graph = "reject";
    render(<ConstellationLoader data={constellation} />);
    expect(await screen.findByRole("region", { name: "Roles" })).toBeInTheDocument();
    expect(screen.getByText(/the graph didn't load/)).toBeInTheDocument();
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    // a retry can't work (the rejected import is cached), so the button reloads the page
    expect(screen.queryByRole("button", { name: "View as graph" })).toBeNull();
    const reload = vi.fn();
    const real = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...real, reload } });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Reload the page" }));
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("the renderer reports a failure (WebGL refused or lost): the list, with the note", async () => {
    render(<ConstellationLoader data={constellation} />);
    await screen.findByTestId("constellation-graph");
    act(() => device.onFail?.(new Error("webgl context lost")));
    expect(screen.queryByTestId("constellation-graph")).toBeNull();
    expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
    expect(screen.getByText(/can't draw the graph/)).toBeInTheDocument();
  });

  it("after a renderer failure the user can try the graph again", async () => {
    render(<ConstellationLoader data={constellation} />);
    await screen.findByTestId("constellation-graph");
    act(() => device.onFail?.(new Error("webgl context lost")));
    await screen.findByRole("region", { name: "Roles" });
    fireEvent.click(screen.getByRole("button", { name: "View as graph" }));
    expect(await screen.findByTestId("constellation-graph")).toBeInTheDocument();
    expect(screen.queryByText(/can't draw the graph/)).toBeNull();
  });

  it("shows a legend of the five kinds", () => {
    device.reason = "low-end"; // list mode: nothing lazy to wait for
    render(<ConstellationLoader data={constellation} />);
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(legend.textContent).toBe("RoleCourseSkillCompanyProject area");
  });

  it("footnotes the hidden connections, only when there are some", () => {
    device.reason = "low-end";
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

  describe("#node= from search", () => {
    it("graph mode: hands the node to the graph, and follows hash changes", async () => {
      window.history.replaceState(null, "", "/explore#node=skill:python");
      render(<ConstellationLoader data={constellation} />);
      await screen.findByTestId("constellation-graph");
      expect(device.focusId).toBe("skill:python");
      act(() => {
        window.history.replaceState(null, "", "/explore#node=course:dbms");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(device.focusId).toBe("course:dbms");
    });

    it("list mode: scrolls to and focuses that entry", () => {
      device.reason = "low-end";
      window.history.replaceState(null, "", "/explore#node=company:infosys");
      render(<ConstellationLoader data={constellation} />);
      expect(screen.getByTestId("constellation-item-company:infosys")).toHaveFocus();
    });

    it("a node that isn't drawn: an honest note with a search link, nothing else", () => {
      device.reason = "low-end";
      window.history.replaceState(null, "", "/explore#node=skill:cobol-legacy%26x");
      render(<ConstellationLoader data={constellation} />);
      expect(screen.getByText(/isn't drawn here/)).toBeInTheDocument();
      expect(screen.getByText(/120 most-shared names/)).toBeInTheDocument();
      expect(screen.queryByText(/fewer than 5/)).toBeNull();
      expect(screen.getByRole("link", { name: "Search for it" })).toHaveAttribute(
        "href",
        "/search?q=cobol%20legacy%26x",
      );
      expect(screen.getByRole("region", { name: "Roles" })).toBeInTheDocument();
    });
  });
});
