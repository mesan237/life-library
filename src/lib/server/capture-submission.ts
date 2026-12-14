// One Capture as the Capture screen submits it, whether from the form or, for a
// capture queued offline, from the device's queue (POST /api/captures). Both
// paths share this so a replayed capture behaves exactly like the first send.
import type { Clock } from "./clock.ts";
import {
  captureText,
  captureUrl,
  isSingleUrl,
  SOURCE_LIMITS,
  type CaptureFailure,
  type LibraryDependencies,
  type UrlCaptureFailure,
} from "./library/index.ts";
import { log } from "./log.ts";
import { queueDiscovery, queueSourceExtraction, type ProcessingQueue } from "./processing/index.ts";

/** The Capture screen's fields, as typed. Missing fields are "". */
export type CaptureFields = {
  text: string;
  note: string;
  transcript: string;
  idempotencyKey: string;
  sourceId: string;
  sourceName: string;
  sourceKind: string;
  sourceUrl: string;
};

export const CAPTURE_FIELD_NAMES = [
  "text",
  "note",
  "transcript",
  "idempotencyKey",
  "sourceId",
  "sourceName",
  "sourceKind",
  "sourceUrl",
] as const satisfies ReadonlyArray<keyof CaptureFields>;

export type CaptureSubmissionDependencies = {
  library: LibraryDependencies;
  clock: Clock;
  queue: ProcessingQueue;
  /** Search by meaning is on (M3, P56): a new Discovery also queues its embedding. */
  embeddings?: boolean | undefined;
};

export type CaptureSubmissionResult =
  | { ok: true; location: string }
  | { ok: false; reason: CaptureFailure | UrlCaptureFailure; message: string };

const messages: Record<CaptureFailure | UrlCaptureFailure, string> = {
  text_empty: "Write something to capture.",
  text_too_long: "That's too long. Keep it under 10,000 characters.",
  note_too_long: "The Note is too long. Keep it under 10,000 characters.",
  invalid_key: "Something went wrong. Please try again.",
  source_not_found: "That Source no longer exists. Choose or name another.",
  source_kind_invalid: "Choose what kind of Source this is.",
  source_name_empty: "Give the Source a name.",
  source_name_too_long: `Keep the Source name under ${String(SOURCE_LIMITS.nameLength)} characters.`,
  source_url_invalid: "The Source's web address doesn't look right. It should start with https://",
  source_url_required: "A URL Source needs its web address.",
  url_invalid: "That link doesn't look like a web address. It should start with https://",
  transcript_too_long: "That transcript is too long. Keep it under 500,000 characters.",
};

/** The Source part of the form: a chosen Source id, or a name (and kind, address) to reuse or create. */
function sourceInput(fields: CaptureFields) {
  if (fields.sourceId) return { id: fields.sourceId };
  if (!fields.sourceName.trim() && !fields.sourceUrl.trim()) return undefined;
  return { name: fields.sourceName, url: fields.sourceUrl, kind: fields.sourceKind };
}

function logQueueFailure(error: unknown) {
  log.error("capture.queue_failed", {
    category: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Saves a Capture and queues its processing. Returns where to show it: the new
 * Discovery for text, the Source for a link. Sending the same idempotency key
 * again stores nothing new and returns the same place.
 */
export async function submitCapture(
  { library, clock, queue, embeddings }: CaptureSubmissionDependencies,
  userId: string,
  fields: CaptureFields
): Promise<CaptureSubmissionResult> {
  const failure = (reason: CaptureFailure | UrlCaptureFailure) =>
    ({ ok: false, reason, message: messages[reason] }) as const;

  if (isSingleUrl(fields.text)) {
    // A link: saved as a Source whose content is extracted (Source fields are for typed text).
    const result = await captureUrl(library, userId, {
      url: fields.text,
      note: fields.note,
      transcript: fields.transcript,
      idempotencyKey: fields.idempotencyKey,
    });
    if (!result.ok) return failure(result.reason);
    if (result.extracting) {
      await queueSourceExtraction({ db: library.db, clock, queue }, userId, result.sourceId).catch(
        logQueueFailure
      );
    }
    const query =
      result.duplicateOf && !result.extracting
        ? `?captured=${result.duplicateOf.capturedAt.toISOString()}`
        : "?new";
    return { ok: true, location: `/sources/${result.sourceId}${query}` };
  }

  const result = await captureText(library, userId, {
    text: fields.text,
    note: fields.note,
    idempotencyKey: fields.idempotencyKey,
    source: sourceInput(fields),
  });
  if (!result.ok) return failure(result.reason);
  if (result.created && result.discoveryId) {
    // The Discovery is saved; if queuing fails, the worker's sweep queues it later.
    await queueDiscovery(
      { db: library.db, clock, queue, embeddings },
      userId,
      result.discoveryId
    ).catch(logQueueFailure);
  }
  // A replayed capture whose Discovery was deleted since: nothing to show.
  if (result.discoveryId === null) return { ok: true, location: "/library" };
  return { ok: true, location: `/discoveries/${result.discoveryId}?captured` };
}
