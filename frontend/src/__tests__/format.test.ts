import { daysUntil, deadlineLabel, feeLabel, greeting, scopeLabel } from "@/lib/format";

const NOW = new Date("2027-01-10T12:00:00Z");

describe("format helpers", () => {
  it("computes days until a deadline", () => {
    expect(daysUntil("2027-01-15T12:00:00Z", NOW)).toBe(5);
    expect(daysUntil(null, NOW)).toBeNull();
  });

  it("labels deadlines by urgency without inventing missing ones", () => {
    expect(deadlineLabel(null, NOW)).toEqual({ text: "No deadline stated", tone: "unknown" });
    expect(deadlineLabel("2027-01-12T12:00:00Z", NOW).tone).toBe("urgent");
    expect(deadlineLabel("2027-01-20T12:00:00Z", NOW).tone).toBe("soon");
    expect(deadlineLabel("2027-03-01T12:00:00Z", NOW).tone).toBe("normal");
    expect(deadlineLabel("2027-01-01T12:00:00Z", NOW).tone).toBe("closed");
  });

  it("distinguishes free from unknown fees", () => {
    expect(feeLabel(0, "USD")).toBe("Free");
    expect(feeLabel(null, null)).toBe("Fee not stated");
    expect(feeLabel(25, "USD")).toBe("USD 25");
  });

  it("describes geographic scope", () => {
    expect(scopeLabel({ scope: "International", country: null, continent: "Global" })).toBe("International");
    expect(scopeLabel({ scope: "Continental", country: null, continent: "Africa" })).toBe("Africa");
    expect(scopeLabel({ scope: "Country", country: "Nigeria", continent: "Africa" })).toBe("Nigeria");
    expect(scopeLabel({ scope: null, country: null, continent: null })).toBe("Scope not stated");
  });

  it("greets by time of day", () => {
    expect(greeting(new Date(2027, 0, 1, 9))).toBe("Good morning");
    expect(greeting(new Date(2027, 0, 1, 15))).toBe("Good afternoon");
    expect(greeting(new Date(2027, 0, 1, 21))).toBe("Good evening");
  });
});
