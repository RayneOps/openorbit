import { fireEvent, render, screen } from "@testing-library/react";

import { OpportunityCard } from "@/components/OpportunityCard";
import type { OpportunityListItem } from "@/lib/types";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

const base: OpportunityListItem = {
  id: "1", title: "Global Student AI Hackathon", slug: "global-student-ai-hackathon", short_description: null,
  type: "Hackathons", scope: "International", country: null, continent: "Global", location: "Online", format: "Online",
  organizer: "Example Labs", deadline: null, application_fee: 0, currency: "USD", prize: null, funding: null,
  eligibility: ["Students enrolled in any university"], competitiveness_level: "Unknown", status: "published",
  is_demo: false, first_discovered_at: "2027-01-01T00:00:00Z",
};

describe("OpportunityCard", () => {
  it("shows the required fields and honest unknown states", () => {
    render(<OpportunityCard opportunity={base} />);
    expect(screen.getByText("Global Student AI Hackathon")).toBeInTheDocument();
    expect(screen.getByText("Hackathons")).toBeInTheDocument();
    expect(screen.getByText("International")).toBeInTheDocument();
    expect(screen.getByText("No deadline stated")).toBeInTheDocument();
    expect(screen.getByText("Not stated")).toBeInTheDocument(); // prize
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByText("Example Labs")).toBeInTheDocument();
    expect(screen.getByText(/Students enrolled/)).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument(); // match not computed
    expect(screen.getByRole("link", { name: "View opportunity" })).toHaveAttribute("href", "/opportunities/global-student-ai-hackathon");
  });

  it("renders match percentage and reasons", () => {
    render(<OpportunityCard opportunity={base} showReasons match={{
      match_score: 87, eligibility: "eligible", reasons: ["Nigeria applicants accepted"], missing_information: [], warnings: [],
    }} />);
    expect(screen.getByText("87%")).toBeInTheDocument();
    expect(screen.getByText("Nigeria applicants accepted")).toBeInTheDocument();
  });

  it("toggles save", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<OpportunityCard opportunity={base} saved={false} onToggleSave={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onToggle).toHaveBeenCalledWith("1");
    rerender(<OpportunityCard opportunity={base} saved onToggleSave={onToggle} />);
    expect(screen.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  });

  it("flags demo data", () => {
    render(<OpportunityCard opportunity={{ ...base, is_demo: true }} />);
    expect(screen.getByText("Demo")).toBeInTheDocument();
  });
});
