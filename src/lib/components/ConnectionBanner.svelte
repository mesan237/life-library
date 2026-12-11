<script lang="ts">
  // UX spec §2: a thin banner when the device is offline, and when captures are
  // waiting on the device (it opens the queue). It also sends waiting captures
  // when the app opens and when the connection comes back (ticket 19).
  import {
    listQueued,
    onQueueChange,
    sendQueued,
    SENDING_TIMEOUT_MS,
    setCurrentUser,
  } from "#lib/capture-queue.ts";
  import { beforeNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { onMount } from "svelte";

  let { userId }: { userId: string } = $props();

  let online = $state(true);
  let waiting = $state(0);

  async function refresh() {
    waiting = (await listQueued().catch(() => [])).length;
  }

  let retry: ReturnType<typeof setTimeout> | undefined;

  function send() {
    if (!navigator.onLine) return;
    sendQueued()
      .then((summary) => {
        // Another page or the service worker was sending some: check again once
        // their mark has expired, in case that send was cut off.
        if (summary.busy > 0) {
          clearTimeout(retry);
          retry = setTimeout(send, SENDING_TIMEOUT_MS + 1_000);
        }
      })
      .catch(() => undefined);
  }

  onMount(() => {
    online = navigator.onLine;
    const stopWatching = onQueueChange(() => void refresh());
    void setCurrentUser(userId)
      .catch(() => undefined)
      .then(refresh)
      .then(send);
    // Keep Capture and the queue on the device, so they open without a connection.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => registration.active?.postMessage("warm-pages"))
        .catch(() => undefined);
    }

    const goOnline = () => {
      online = true;
      send();
    };
    const goOffline = () => {
      online = false;
    };
    addEventListener("online", goOnline);
    addEventListener("offline", goOffline);
    return () => {
      clearTimeout(retry);
      stopWatching();
      removeEventListener("online", goOnline);
      removeEventListener("offline", goOffline);
    };
  });

  // Offline, in-app navigation can't fetch the next page's data. Load the page
  // instead, so the service worker can show its kept copy or "You're offline".
  // A shallow navigation loads nothing, so it is left alone.
  beforeNavigate(({ to, type, shallow, cancel }) => {
    if (navigator.onLine || shallow || !to || type === "leave") return;
    if (to.url.origin !== location.origin) return;
    cancel();
    location.href = to.url.href;
  });

  let onQueuePage = $derived(page.url.pathname === "/capture/queue");
</script>

<div aria-live="polite">
  {#if !online}
    <p class="banner">You're offline. Captures are saved on this device and sent later.</p>
  {/if}
  {#if waiting > 0 && !onQueuePage}
    <p class="banner">
      <a href={resolve("/(app)/capture/queue")}>
        {waiting === 1 ? "1 capture" : `${String(waiting)} captures`} waiting to be sent
      </a>
    </p>
  {/if}
</div>

<style>
  .banner {
    margin: -0.5rem 0 1rem;
    padding: 0.5rem 1rem;
    background: var(--panel);
    border-left: 4px solid var(--warning);
    border-radius: 4px;
    font-size: 0.95rem;
  }
  .banner a {
    display: inline-block;
    min-height: 44px;
    line-height: 44px;
    margin: -0.5rem 0;
  }
</style>
