// The capture queue on the device (ticket 19, P14): captures made offline wait
// in IndexedDB with their idempotency key until they can be sent. Used by the
// pages and by the service worker, so it only uses APIs both have (IndexedDB,
// fetch, BroadcastChannel). No library: the queue needs five operations.

/** The Capture screen's fields, as typed (the server's CaptureFields). */
export type QueuedFields = {
  text: string;
  note: string;
  transcript: string;
  idempotencyKey: string;
  sourceId: string;
  sourceName: string;
  sourceKind: string;
  sourceUrl: string;
};

export type QueuedCapture = {
  /** The idempotency key: also the record's key, so queuing the same form twice keeps one. */
  id: string;
  fields: QueuedFields;
  /** The account that was signed in when it was captured, so it is never sent to another. */
  userId: string | null;
  capturedAt: number;
  /**
   * waiting: will be sent. signed_out: the server wants a sign-in (or another
   * account is signed in); retried after sign-in. rejected: the server refused
   * it for good (see message); the user deletes it.
   */
  state: "waiting" | "signed_out" | "rejected";
  message?: string;
  /** Set while a page or the service worker is sending it. */
  sendingSince?: number;
};

const DB_NAME = "life-library";
const STORE = "captures";
const META = "meta";
const CHANNEL = "capture-queue";
/** A send that started this long ago is assumed abandoned (tab closed, worker stopped). */
// Short, because a send cut off by leaving the page never clears its mark, and
// sending twice is harmless (the idempotency key stores it once).
export const SENDING_TIMEOUT_MS = 15_000;
export const SYNC_TAG = "send-captures";

const FIELD_NAMES: ReadonlyArray<keyof QueuedFields> = [
  "text",
  "note",
  "transcript",
  "idempotencyKey",
  "sourceId",
  "sourceName",
  "sourceKind",
  "sourceUrl",
];

/** The Capture form's fields, read from a submitted form. */
export function fieldsFromForm(form: FormData): QueuedFields {
  const read = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  return Object.fromEntries(FIELD_NAMES.map((name) => [name, read(name)])) as QueuedFields;
}

let opening: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
      request.result.createObjectStore(META);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      opening = undefined;
      reject(request.error ?? new Error("IndexedDB unavailable"));
    };
  });
  return opening;
}

/** Runs `work` in one transaction and resolves with its result once committed. */
async function transact<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => IDBRequest<T> | (() => T)
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const pending = work(tx);
    tx.oncomplete = () => {
      resolve(typeof pending === "function" ? pending() : pending.result);
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error("IndexedDB transaction failed"));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    };
  });
}

/** Tells every page and the service worker that the queue changed. */
function changed() {
  if (typeof BroadcastChannel === "undefined") return;
  // A message reaches every other channel object, including ones in this context.
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("changed");
  channel.close();
}

/** Calls `listener` whenever the queue changes, in this context or another. Returns a stop function. */
export function onQueueChange(listener: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = () => {
    listener();
  };
  return () => {
    channel.close();
  };
}

export async function listQueued(): Promise<QueuedCapture[]> {
  const all = await transact<QueuedCapture[]>(STORE, "readonly", (tx) =>
    tx.objectStore(STORE).getAll()
  );
  return all.sort((a, b) => a.capturedAt - b.capturedAt);
}

export async function enqueue(fields: QueuedFields, userId: string | null): Promise<void> {
  const capture: QueuedCapture = {
    id: fields.idempotencyKey,
    fields,
    userId,
    capturedAt: Date.now(),
    state: "waiting",
  };
  await transact(STORE, "readwrite", (tx) => tx.objectStore(STORE).put(capture));
  changed();
}

export async function removeQueued(id: string): Promise<void> {
  await transact(STORE, "readwrite", (tx) => tx.objectStore(STORE).delete(id));
  changed();
}

/** Remembers which account is signed in on this device, for captures queued by the service worker. */
export async function setCurrentUser(userId: string): Promise<void> {
  await transact(META, "readwrite", (tx) => tx.objectStore(META).put(userId, "userId"));
}

export async function getCurrentUser(): Promise<string | null> {
  const value = await transact<unknown>(META, "readonly", (tx) =>
    tx.objectStore(META).get("userId")
  );
  return typeof value === "string" ? value : null;
}

/** Marks a capture as being sent, unless someone else is already sending it. */
async function claim(id: string, now: number): Promise<QueuedCapture | null> {
  let claimed: QueuedCapture | null = null;
  await transact(STORE, "readwrite", (tx) => {
    const store = tx.objectStore(STORE);
    const request = store.get(id) as IDBRequest<QueuedCapture | undefined>;
    request.onsuccess = () => {
      const capture = request.result;
      if (!capture || capture.state === "rejected") return;
      if (capture.sendingSince && now - capture.sendingSince < SENDING_TIMEOUT_MS) return;
      claimed = { ...capture, sendingSince: now };
      store.put(claimed);
    };
    return () => claimed;
  });
  return claimed;
}

async function settle(capture: QueuedCapture, update: Partial<QueuedCapture> | "sent") {
  await transact(STORE, "readwrite", (tx) => {
    const store = tx.objectStore(STORE);
    if (update === "sent") {
      store.delete(capture.id);
    } else {
      const { sendingSince: _, ...rest } = capture;
      store.put({ ...rest, ...update });
    }
    return () => undefined;
  });
  changed();
}

/** `busy`: captures someone else was sending; try again after SENDING_TIMEOUT_MS. */
export type SendSummary = { sent: number; waiting: number; busy: number; networkFailed: boolean };

let sending: Promise<SendSummary> | undefined;

/**
 * Sends every capture that can be sent, oldest first. A network failure stops
 * the run and leaves the rest waiting; the server's answers settle each one.
 * Calls made while a run is going join that run.
 */
export function sendQueued(endpoint = "/api/captures"): Promise<SendSummary> {
  sending ??= sendAll(endpoint).finally(() => {
    sending = undefined;
  });
  return sending;
}

async function sendAll(endpoint: string): Promise<SendSummary> {
  const summary: SendSummary = { sent: 0, waiting: 0, busy: 0, networkFailed: false };
  for (const queued of await listQueued()) {
    if (queued.state === "rejected") continue;
    if (summary.networkFailed) {
      summary.waiting += 1;
      continue;
    }
    const capture = await claim(queued.id, Date.now());
    if (!capture) {
      summary.busy += 1;
      continue;
    }
    changed();

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ...capture.fields, userId: capture.userId ?? "" }),
      });
    } catch {
      summary.networkFailed = true;
      summary.waiting += 1;
      await settle(capture, {});
      continue;
    }

    if (response.ok) {
      summary.sent += 1;
      await settle(capture, "sent");
    } else if (response.status === 401 || response.status === 409) {
      await settle(capture, { state: "signed_out" });
    } else if (response.status === 400) {
      const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
      const message = typeof body?.message === "string" ? body.message : undefined;
      await settle(capture, { state: "rejected", ...(message ? { message } : {}) });
    } else {
      // A server or proxy error: try again later.
      summary.waiting += 1;
      await settle(capture, {});
    }
  }
  return summary;
}
