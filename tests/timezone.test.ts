import { describe, expect, it } from "vitest";
import { instantToZonedInput, zonedInputToInstant } from "@/lib/timezone";

describe("class timezone conversion", () => {
  it("shows an instant as wall-clock time in the class timezone", () => {
    expect(instantToZonedInput("2026-12-08T02:30:00.000Z", "Asia/Tehran")).toBe("2026-12-08T06:00");
    expect(instantToZonedInput("2026-12-08T20:30:00.000Z", "Asia/Tehran")).toBe("2026-12-09T00:00");
  });

  it("round-trips wall-clock values without shifting the day", () => {
    const local = "2026-12-08T23:30";
    const instant = zonedInputToInstant(local, "Asia/Tehran");
    expect(instant.toISOString()).toBe("2026-12-08T20:00:00.000Z");
    expect(instantToZonedInput(instant.toISOString(), "Asia/Tehran")).toBe(local);
  });

  it("handles a southern-hemisphere timezone", () => {
    expect(zonedInputToInstant("2026-12-08T09:00", "Australia/Sydney").toISOString()).toBe("2026-12-07T22:00:00.000Z");
  });

  it("rejects a wall-clock time skipped by daylight saving", () => {
    expect(() => zonedInputToInstant("2026-03-08T02:30", "America/New_York")).toThrow(/does not exist/);
  });

  it("rejects malformed input", () => {
    expect(() => zonedInputToInstant("8/12/2026 09:00", "Asia/Tehran")).toThrow(/valid date/);
  });
});
