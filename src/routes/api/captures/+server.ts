// Receives captures that were queued on the device while offline (ticket 19).
// The queue replays them with their idempotency key, so a capture sent twice is
// stored once.
//
//   200 { ok: true, location }      saved (or already saved)
//   400 { ok: false, message }      rejected for good: the user must change or delete it
//   401 { ok: false, reason: "signed_out" }
//   409 { ok: false, reason: "other_user" }  queued by another account on this device
import { getApp } from "#lib/server/app.ts";
import {
  CAPTURE_FIELD_NAMES,
  submitCapture,
  type CaptureFields,
} from "#lib/server/capture-submission.ts";
import type { RequestHandler } from "./$types";

function readFields(body: unknown): CaptureFields | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  const entries = CAPTURE_FIELD_NAMES.map((name) => {
    const value = record[name] ?? "";
    return [name, typeof value === "string" ? value : null] as const;
  });
  if (entries.some(([, value]) => value === null)) return null;
  return Object.fromEntries(entries) as CaptureFields;
}

export const POST: RequestHandler = async ({ locals, request }) => {
  // An account scheduled for deletion takes no new captures: they wait on the device.
  if (!locals.user || locals.user.deletionScheduledFor)
    return Response.json({ ok: false, reason: "signed_out" }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const fields = readFields(body);
  if (!fields) {
    return Response.json(
      { ok: false, message: "Something went wrong. Please try again." },
      { status: 400 }
    );
  }
  const queuedBy = (body as Record<string, unknown>)["userId"];
  if (typeof queuedBy === "string" && queuedBy !== "" && queuedBy !== locals.user.id) {
    return Response.json({ ok: false, reason: "other_user" }, { status: 409 });
  }

  const result = await submitCapture(await getApp(), locals.user.id, fields);
  if (!result.ok) return Response.json({ ok: false, message: result.message }, { status: 400 });
  return Response.json({ ok: true, location: result.location });
};
