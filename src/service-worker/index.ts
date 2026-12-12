// The service worker (ticket 19, P14). It keeps the app's built files so pages
// start without the network, keeps the two pages that work offline (Capture
// and the capture queue), and sends queued captures through Background Sync
// where the browser has it. Everything else needs a connection: offline, other
// pages show "You're offline".
import { version } from "$app/env";
import { assets, immutable } from "$app/manifest";
import { self } from "$app/service-worker";
import {
  enqueue,
  fieldsFromForm,
  getCurrentUser,
  sendQueued,
  SYNC_TAG,
} from "#lib/capture-queue.ts";
import { reminderText } from "#lib/reminder-wording.ts";

/** Background Sync is not in TypeScript's WebWorker library yet. */
type SyncEvent = ExtendableEvent & { readonly tag: string };
type SyncRegistration = ServiceWorkerRegistration & {
  sync?: { register(tag: string): Promise<void> };
};

const ASSET_CACHE = `assets-${version}`;
const PAGE_CACHE = "pages";
/** Pages kept for offline use. Both are under (app), so they hold the signed-in user's data. */
const OFFLINE_PAGES = ["/capture", "/capture/queue"];
const OFFLINE_FALLBACK = "/offline.html";

const assetPaths = [...immutable, ...assets].map(({ path }) =>
  path.startsWith("/") ? path : `/${path}`
);
const assetSet = new Set(assetPaths);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      await cache.addAll(assetPaths);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== ASSET_CACHE && key !== PAGE_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
      // Kept pages refer to the previous version's files: fetch them again.
      await warmPages({ refresh: true });
    })()
  );
});

self.addEventListener("message", (event) => {
  const data: unknown = event.data;
  if (data === "warm-pages") event.waitUntil(warmPages({ refresh: false }));
  if (data === "clear-pages") event.waitUntil(caches.delete(PAGE_CACHE));
});

self.addEventListener("sync", (event) => {
  const sync = event as SyncEvent;
  if (sync.tag !== SYNC_TAG) return;
  sync.waitUntil(
    sendQueued().then((summary) => {
      // Failing the sync makes the browser try again later.
      if (summary.networkFailed) throw new Error("Still offline");
    })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && request.mode === "navigate" && url.pathname === "/capture") {
    event.respondWith(postCapture(request));
    return;
  }
  if (request.method !== "GET") return;

  if (assetSet.has(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, url));
  }
});

async function cacheFirst(request: Request): Promise<Response> {
  const cached = await caches.match(request, { cacheName: ASSET_CACHE });
  return cached ?? fetch(request);
}

const pageKey = (pathname: string) => new URL(pathname, self.location.origin).href;

async function networkFirstPage(request: Request, url: URL): Promise<Response> {
  const kept = OFFLINE_PAGES.includes(url.pathname);
  try {
    const response = await fetch(request);
    if (kept) {
      if (response.status === 200 && response.type === "basic") {
        const cache = await caches.open(PAGE_CACHE);
        await cache.put(pageKey(url.pathname), response.clone());
      } else if (response.type === "opaqueredirect") {
        // An (app) page that redirects: signed out. Drop the previous user's pages.
        await caches.delete(PAGE_CACHE);
      }
    }
    return response;
  } catch {
    const cached = kept
      ? await caches.match(pageKey(url.pathname), { cacheName: PAGE_CACHE, ignoreVary: true })
      : undefined;
    return (
      cached ??
      (await caches.match(OFFLINE_FALLBACK, { cacheName: ASSET_CACHE })) ??
      Response.error()
    );
  }
}

/** Fetches the offline pages into the cache: all of them, or only the missing ones. */
async function warmPages({ refresh }: { refresh: boolean }): Promise<void> {
  const cache = await caches.open(PAGE_CACHE);
  await Promise.all(
    OFFLINE_PAGES.map(async (pathname) => {
      const key = pageKey(pathname);
      if (!refresh && (await cache.match(key, { ignoreVary: true }))) return;
      const response = await fetch(key, {
        credentials: "same-origin",
        redirect: "manual",
        headers: { Accept: "text/html" },
      }).catch(() => null);
      if (response?.status === 200) await cache.put(key, response);
    })
  );
}

/**
 * The Capture form posted without JavaScript, or when the device thought it was
 * online but the request failed: keep the capture on the device and show
 * Capture again with "Saved on this device".
 */
async function postCapture(request: Request): Promise<Response> {
  const copy = request.clone();
  try {
    return await fetch(request);
  } catch {
    const fields = fieldsFromForm(await copy.formData());
    if (!fields.idempotencyKey) fields.idempotencyKey = crypto.randomUUID();
    await enqueue(fields, await getCurrentUser());
    await (self.registration as SyncRegistration).sync?.register(SYNC_TAG).catch(() => undefined);
    return Response.redirect(new URL("/capture?saved", self.location.origin).href, 303);
  }
}

// The daily reminder (M2 ticket 08): the payload holds only the count (P49).
self.addEventListener("push", (event) => {
  let count = 0;
  try {
    const data: unknown = event.data?.json();
    if (
      typeof data === "object" &&
      data !== null &&
      "count" in data &&
      typeof data.count === "number"
    )
      count = data.count;
  } catch {
    // Not JSON: show nothing specific.
  }
  if (count < 1) return;
  event.waitUntil(
    self.registration.showNotification(reminderText(count), {
      tag: "daily-reminder",
      icon: "/icon-192.png",
      data: { url: "/today" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        await open.navigate("/today");
      } else await self.clients.openWindow("/today");
    })()
  );
});
