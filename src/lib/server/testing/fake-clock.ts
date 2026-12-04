import type { Clock } from "../clock";

export type FakeClock = Clock & {
  set(date: Date): void;
  advance(milliseconds: number): void;
};

/** A Clock that only moves when the test tells it to. */
export function createFakeClock(start = new Date("2026-01-01T00:00:00Z")): FakeClock {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    set: (date) => {
      current = new Date(date);
    },
    advance: (milliseconds) => {
      current = new Date(current.getTime() + milliseconds);
    },
  };
}
