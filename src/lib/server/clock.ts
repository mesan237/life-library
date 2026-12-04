/**
 * Clock port: the only way domain code reads the current time, so tests can
 * control quotas, grace periods and retries. Pattern for every other port:
 * a type, a production adapter here, and a fake under `testing/`.
 */
export type Clock = {
  now(): Date;
};

export const systemClock: Clock = {
  now: () => new Date(),
};
