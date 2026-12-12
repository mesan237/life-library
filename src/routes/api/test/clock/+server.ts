// End-to-end tests only (TEST_CLOCK=1): moves the signed-in user's clock for
// Practices forward, so a test can reach an Experiment's end (M2 ticket 05).
//   204  done      400  days not 0–400      401  signed out      404  not enabled
import { shiftClock, testClockEnabled } from "#lib/server/app.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request }) => {
  if (!testClockEnabled) return new Response(null, { status: 404 });
  if (!locals.user) return new Response(null, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const days = typeof body === "object" && body !== null && "days" in body ? body.days : null;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 0 || days > 400)
    return new Response(null, { status: 400 });
  shiftClock(locals.user.id, days);
  return new Response(null, { status: 204 });
};
