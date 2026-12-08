import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ requestLink: vi.fn() }));

import { LoginForm } from "@/components/LoginForm";
import { requestLink } from "@/lib/api";

describe("LoginForm", () => {
  beforeEach(() => vi.mocked(requestLink).mockReset());

  it("submits the email and shows the confirmation copy", async () => {
    vi.mocked(requestLink).mockResolvedValue(undefined);
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.com" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );
    expect(requestLink).toHaveBeenCalledWith("a@b.com");
    expect(
      await screen.findByText(
        "Check your inbox — we sent a sign-in link to a@b.com. It expires in 15 minutes.",
      ),
    ).toBeInTheDocument();
  });

  it.each(["", "not-an-email"])("rejects invalid email %j", async (value) => {
    render(<LoginForm />);
    if (value) fireEvent.change(screen.getByLabelText("Email"), { target: { value: value } });
    fireEvent.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(requestLink).not.toHaveBeenCalled();
  });

  it("announces a validation error once, wired to the input", () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });
});
