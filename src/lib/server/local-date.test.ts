import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isoWeekday, isTimeZone, localDate, TIME_ZONES } from "./local-date";

describe("local dates", () => {
  it("gives the date in the user's zone, around midnight and daylight saving", () => {
    expect(localDate(new Date("2026-12-12T04:30:00Z"), "America/Toronto")).toBe("2026-12-11");
    expect(localDate(new Date("2026-12-12T05:00:00Z"), "America/Toronto")).toBe("2026-12-12");
    expect(localDate(new Date("2026-12-11T23:30:00Z"), "Africa/Douala")).toBe("2026-12-12");
    expect(localDate(new Date("2026-12-11T23:30:00Z"), null)).toBe("2026-12-11");
    // Toronto moves to summer time on 8 March 2026: midnight is 05:00 UTC before, 04:00 after.
    expect(localDate(new Date("2026-03-08T04:30:00Z"), "America/Toronto")).toBe("2026-03-07");
    expect(localDate(new Date("2026-03-09T04:30:00Z"), "America/Toronto")).toBe("2026-03-09");
  });

  it("counts calendar days, across months, years and daylight saving", () => {
    expect(addDays("2026-12-12", 20)).toBe("2027-01-01");
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-12", "2027-01-01")).toBe(20);
    expect(daysBetween("2026-03-09", "2026-03-07")).toBe(-2);
  });

  it("gives ISO weekdays", () => {
    expect(isoWeekday("2026-12-14")).toBe(1); // Monday
    expect(isoWeekday("2026-12-13")).toBe(7); // Sunday
  });

  it("recognises time zones", () => {
    expect(isTimeZone("America/Toronto")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
    expect(TIME_ZONES[0]).toBe("UTC");
    expect(TIME_ZONES).toContain("Africa/Douala");
  });
});
