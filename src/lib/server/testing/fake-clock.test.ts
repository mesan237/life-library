import { describe, expect, it } from "vitest";
import { createFakeClock } from "./fake-clock";

describe("fake clock", () => {
  it("only moves when told to", () => {
    const clock = createFakeClock(new Date("2026-12-04T00:00:00Z"));
    expect(clock.now().toISOString()).toBe("2026-12-04T00:00:00.000Z");

    clock.advance(14 * 24 * 60 * 60 * 1000);
    expect(clock.now().toISOString()).toBe("2026-12-18T00:00:00.000Z");

    clock.set(new Date("2027-01-01T00:00:00Z"));
    expect(clock.now().toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("hands out copies, so callers cannot move time", () => {
    const clock = createFakeClock();
    clock.now().setFullYear(2000);
    expect(clock.now().getUTCFullYear()).toBe(2026);
  });
});
