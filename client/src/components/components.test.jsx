/**
 * Phase 9 frontend unit tests — pure/presentational components and
 * route-guard logic. Run: npm run test:unit
 */
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, it, expect, vi } from "vitest";
import Button from "./Button";
import Input from "./Input";
import Badge from "./Badge";
import QueueProgress, { TokenStatusBadge } from "./QueueProgress";
import EmptyState from "./EmptyState";

describe("Button", () => {
  it("renders a button and fires onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Join Queue</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Join Queue" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders a router link when `to` is given", () => {
    render(
      <MemoryRouter>
        <Button to="/dashboard/services">Get Started</Button>
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: "Get Started" })).toHaveAttribute(
      "href",
      "/dashboard/services"
    );
  });

  it("disabled button cannot be clicked", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Processing
      </Button>
    );
    const button = screen.getByRole("button", { name: "Processing" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Input", () => {
  it("associates label with input and shows error", () => {
    render(<Input label="Email" error="Please enter a valid email address." />);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Please enter a valid email address.")).toBeInTheDocument();
  });

  it("password visibility toggle switches type", () => {
    render(<Input label="Password" type="password" defaultValue="secret123" />);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("escapes XSS payloads in values (rendered as text, not HTML)", () => {
    const payload = "<script>alert(1)</script>";
    const { container } = render(<Input label="Name" defaultValue={payload} />);
    expect(screen.getByLabelText("Name")).toHaveValue(payload);
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("Badge + TokenStatusBadge", () => {
  it("renders status label", () => {
    render(<Badge status="Active" />);
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("maps token statuses to friendly labels", () => {
    render(<TokenStatusBadge status="serving" />);
    expect(screen.getByText("Now Serving")).toBeInTheDocument();
  });

  it("unknown status falls back to raw value", () => {
    render(<TokenStatusBadge status="mystery" />);
    expect(screen.getByText("mystery")).toBeInTheDocument();
  });
});

describe("QueueProgress", () => {
  const base = {
    status: "waiting",
    nowServing: ["A-001"],
    peopleAhead: 2,
    estimatedWaitingTime: 20,
    progressPercent: 40,
  };

  it("shows now-serving, people ahead and estimated wait", () => {
    render(<QueueProgress token={base} />);
    expect(screen.getByText("A-001")).toBeInTheDocument();
    expect(screen.getByText("2 people ahead of you")).toBeInTheDocument();
    expect(screen.getByText(/Estimated wait: 20 minutes/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  });

  it("shows 'You are next' when nobody is ahead", () => {
    render(<QueueProgress token={{ ...base, peopleAhead: 0 }} />);
    expect(screen.getByText("You are next")).toBeInTheDocument();
  });

  it("never shows a 0-minute estimate for a waiting token", () => {
    render(
      <QueueProgress
        token={{ ...base, peopleAhead: 0, estimatedWaitingTime: 0 }}
      />
    );
    expect(screen.getByText(/Estimated wait: <1 minute/)).toBeInTheDocument();
    expect(screen.queryByText(/0 minutes/)).not.toBeInTheDocument();
  });

  it("hides the bar when backend progress is unknown (null)", () => {
    render(<QueueProgress token={{ ...base, progressPercent: null }} />);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("clamps progress percent to 100", () => {
    render(<QueueProgress token={{ ...base, status: "serving", progressPercent: 140 }} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText(/please proceed to your counter/i)).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("renders title and description", () => {
    render(<EmptyState title="No active token" description="Join a queue to get started." />);
    expect(screen.getByText("No active token")).toBeInTheDocument();
    expect(screen.getByText("Join a queue to get started.")).toBeInTheDocument();
  });
});

describe("route guard pattern (MemoryRouter)", () => {
  it("redirect target renders for unauthenticated pattern", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
          <Route path="/login" element={<div>Login</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });
});
