import { describe, expect, it } from "vitest";

import {
  nextRecurrenceDate,
  parseRecurrence,
  recurrenceLabel,
  recurrenceSpawnText,
} from "../../public/storyboard-text-tools.js";

describe("board recurring-task helpers (mirror of lib/dashboard)", () => {
  it("parses interval and weekday recurrences", () => {
    expect(parseRecurrence("☐ Bible study 📅 2026-12-29 every week")).toEqual({ kind: "interval", amount: 1, unit: "week" });
    expect(parseRecurrence("☐ every Mon/Wed/Fri")).toEqual({ kind: "weekdays", days: [1, 3, 5] });
    expect(parseRecurrence("☐ one-off")).toBeNull();
  });

  it("labels and advances like the dashboard", () => {
    expect(recurrenceLabel({ kind: "weekdays", days: [1, 3, 5] })).toBe("Mon/Wed/Fri");
    expect(nextRecurrenceDate("2026-12-29", { kind: "interval", amount: 1, unit: "week" }, "2026-12-29")).toBe("2027-01-05");
    expect(nextRecurrenceDate("2026-12-01", { kind: "interval", amount: 1, unit: "week" }, "2026-12-29")).toBe("2027-01-05");
  });

  it("rewrites spawn text", () => {
    expect(recurrenceSpawnText("☑ Bible study 📅 2026-12-29 every week", "2027-01-05"))
      .toBe("☐ Bible study 📅 2027-01-05 every week");
    expect(recurrenceSpawnText("☐ Gym 📅 2026-12-29 weekly", "2027-01-05"))
      .toBe("☐ Gym 📅 2027-01-05 weekly");
  });
});
