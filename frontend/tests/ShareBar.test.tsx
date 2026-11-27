import { render, screen } from "@testing-library/react";
import { ShareBar } from "@/components/ShareBar";

describe("ShareBar", () => {
  it("renders people count and percentage", () => {
    render(<ShareBar people={3} share={0.43} />);
    expect(screen.getByText("3 people · 43%")).toBeInTheDocument();
  });

  it("sets the bar width to the share", () => {
    render(<ShareBar people={3} share={0.43} />);
    expect(screen.getByTestId("share-bar-fill")).toHaveStyle({ width: "43%" });
  });
});
