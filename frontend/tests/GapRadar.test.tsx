import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, addRoadmapStep: vi.fn(), setTarget: vi.fn(), getMyPath: vi.fn(), listRoadmap: vi.fn() };
});

import { GapRadar } from "@/components/GapRadar";
import { MyPath } from "@/components/MyPath";
import { SetTargetButton } from "@/components/SetTargetButton";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import {
  ApiError,
  addRoadmapStep,
  getMyPath,
  listRoadmap,
  setTarget,
  type GapItem,
  type GapRadarResult,
  type ShareState,
} from "@/lib/api";

const item = (over: Partial<GapItem>): GapItem => ({
  list: "courses",
  key: "dbms",
  entity_id: 1,
  name: "DBMS",
  people: 8,
  share: 0.8,
  has: false,
  in_roadmap: false,
  ...over,
});

const radar: GapRadarResult = {
  target_role_key: "software-engineer",
  target_role_name: "Software Engineer",
  available: true,
  notice: null,
  cohort_size: 10,
  items: [
    item({ key: "dbms", entity_id: 1, name: "DBMS", share: 0.8, has: true }),
    item({ key: "os", entity_id: 2, name: "Operating Systems", share: 0.6 }),
    item({ list: "internships", key: "tcs", entity_id: 3, name: "TCS", share: 0.7, in_roadmap: true }),
    item({ list: "skills", key: "python", entity_id: 4, name: "Python", share: 0.5 }),
    item({ list: "project_domains", key: "web", entity_id: 5, name: "Web development", share: 0.55 }),
  ],
  gaps: [],
  top_gaps: [],
};

const share: ShareState = {
  sharing: false,
  usn_known: false,
  usn_source: null,
  proctor_name: null,
  notice: null,
};

describe("GapRadar", () => {
  beforeEach(() => {
    vi.mocked(addRoadmapStep).mockReset();
  });

  it("groups rows under the role page's list names", () => {
    render(<GapRadar radar={radar} />);
    for (const h of ["Courses", "Internships", "Skills", "Project domains"]) {
      expect(screen.getByRole("heading", { name: h })).toBeInTheDocument();
    }
  });

  it("reads each row as a share of seniors, never a score", () => {
    render(<GapRadar radar={radar} />);
    expect(screen.getByText("60% of seniors who became Software Engineer had Operating Systems.")).toBeInTheDocument();
    expect(screen.getByText("80% of seniors who became Software Engineer had DBMS.")).toBeInTheDocument();
    expect(screen.queryByText(/score|grade/i)).toBeNull();
  });

  it("ticks what the student has, with no add button", () => {
    render(<GapRadar radar={radar} />);
    const row = screen.getByText(/had DBMS\./).closest("li")!;
    expect(within(row).getByText("You have this")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("shows In your roadmap, disabled, for rows already added", () => {
    render(<GapRadar radar={radar} />);
    const row = screen.getByText(/had TCS\./).closest("li")!;
    expect(within(row).getByRole("button", { name: /In your roadmap/ })).toBeDisabled();
  });

  it("adds a gap to the roadmap and flips the button", async () => {
    vi.mocked(addRoadmapStep).mockResolvedValue({
      id: 9, title: "Operating Systems", entity_id: 2, kind: "course",
      status: "planned", note: null, position: 0, done_at: null,
    });
    const onAdded = vi.fn();
    render(<GapRadar radar={radar} onAdded={onAdded} />);
    const row = screen.getByText(/had Operating Systems\./).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Add to my roadmap: Operating Systems" }));
    expect(await within(row).findByRole("button", { name: /In your roadmap/ })).toBeDisabled();
    expect(addRoadmapStep).toHaveBeenCalledWith({ title: "Operating Systems", entity_id: 2, kind: "course" });
    expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }));
  });

  it("shows the 30-step cap as one alert", async () => {
    vi.mocked(addRoadmapStep).mockRejectedValue(new ApiError(422, "Your roadmap can hold 30 steps."));
    render(<GapRadar radar={radar} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to my roadmap: Python" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your roadmap can hold 30 steps.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("treats 409 Already in your roadmap as added, not as an error", async () => {
    vi.mocked(addRoadmapStep).mockRejectedValue(new ApiError(409, "Already in your roadmap."));
    render(<GapRadar radar={radar} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to my roadmap: Python" }));
    expect(await screen.findByRole("button", { name: "In your roadmap: Python" })).toBeDisabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refreshes the parent's roadmap after a 409", async () => {
    const steps = [{ id: 4, title: "Python", entity_id: 4, kind: "skill", status: "planned" as const, note: null, position: 0, done_at: null }];
    vi.mocked(addRoadmapStep).mockRejectedValue(new ApiError(409, "Already in your roadmap."));
    vi.mocked(listRoadmap).mockResolvedValue(steps);
    const onRoadmapRefreshed = vi.fn();
    render(<GapRadar radar={radar} roadmapIds={[]} onRoadmapRefreshed={onRoadmapRefreshed} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to my roadmap: Python" }));
    await vi.waitFor(() => expect(onRoadmapRefreshed).toHaveBeenCalledWith(steps));
    expect(screen.getByRole("button", { name: "In your roadmap: Python" })).toBeDisabled();
  });

  it("renders the notice when the radar is unavailable", () => {
    const notice = "Fewer than 5 seniors have reached this role yet — pick a broader role or check back later.";
    render(
      <GapRadar
        radar={{ ...radar, available: false, notice, items: [], cohort_size: null }}
      />,
    );
    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add to my roadmap/ })).toBeNull();
  });

  it("disables add buttons while a claim is pending", () => {
    render(<GapRadar radar={radar} pending />);
    for (const b of screen.getAllByRole("button", { name: /Add to my roadmap/ })) expect(b).toBeDisabled();
  });
});

describe("GapRadar long lists", () => {
  it("shows five rows per list until Show all", () => {
    const many = Array.from({ length: 7 }, (_, n) =>
      item({ key: `c${n}`, entity_id: 10 + n, name: `Course ${n}`, share: 0.9 - n / 10 }),
    );
    render(<GapRadar radar={{ ...radar, items: many }} />);
    expect(screen.queryByText(/had Course 6\./)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 7 courses" }));
    expect(screen.getByText(/had Course 6\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
  });
});

describe("MyPath", () => {
  it("asks for a target role when none is set", () => {
    render(
      <MyPath
        radar={{ ...radar, target_role_key: null, target_role_name: null, available: false, items: [] }}
        steps={[]}
        share={share}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Your target role" })).toBeInTheDocument();
  });

  it("disables every control and says why while a claim is pending", () => {
    render(<MyPath radar={radar} steps={[]} share={share} pending />);
    expect(screen.getByText(PENDING_LOCKED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change target" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Share with my proctor" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Add your own step" })).toBeDisabled();
  });
});

describe("MyPath target picker", () => {
  it("says the target was saved when only the refresh fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(setTarget).mockResolvedValue(undefined);
    vi.mocked(getMyPath).mockRejectedValue(new ApiError(500, "boom"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify([{ key: "data-analyst", name: "Data Analyst", people: 13 }]), { status: 200 }),
    );
    render(
      <MyPath
        radar={{ ...radar, target_role_key: null, target_role_name: null, available: false, items: [] }}
        steps={[]}
        share={share}
      />,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Your target role" }), { target: { value: "data" } });
    fireEvent.click(await screen.findByRole("option", { name: /Data Analyst/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Data Analyst is saved as your target. Refresh the page to see what seniors had.",
    );
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});

describe("SetTargetButton", () => {
  it("sets the role as the target and links to My path", async () => {
    vi.mocked(setTarget).mockResolvedValue(undefined);
    render(<SetTargetButton roleKey="software-engineer" />);
    fireEvent.click(screen.getByRole("button", { name: "Set as my target" }));
    expect(setTarget).toHaveBeenCalledWith("software-engineer");
    expect(await screen.findByText("Your target role")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See my path" })).toHaveAttribute("href", "/me#path");
  });

  it("is disabled while a claim is pending", () => {
    render(<SetTargetButton roleKey="software-engineer" pending />);
    expect(screen.getByRole("button", { name: "Set as my target" })).toBeDisabled();
    expect(screen.getByText(PENDING_LOCKED)).toBeInTheDocument();
  });
});
