import { render, screen } from "@testing-library/react";
import { ShareBar } from "@/components/ShareBar";

describe("ShareBar", () => {
  it("renders people count and percentage", () => {
    render(<ShareBar people={3} share={0.43} />);
    expect(screen.getByText("3 people · 43%")).toBeInTheDocument();
  });

  it("uses the singular for one person", () => {
    render(<ShareBar people={1} share={0.2} />);
    expect(screen.getByText("1 person · 20%")).toBeInTheDocument();
  });

  it("sets the bar width to the share", () => {
    render(<ShareBar people={3} share={0.43} />);
    expect(screen.getByTestId("share-bar-fill")).toHaveStyle({ width: "43%" });
  });
});
