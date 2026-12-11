<script lang="ts">
  // UX spec §3.4: captures stored on this device and not yet sent. The list lives
  // in IndexedDB, so it is read in the browser; this page works offline once kept
  // by the service worker.
  import LocalDate from "#lib/components/LocalDate.svelte";
  import {
    listQueued,
    onQueueChange,
    removeQueued,
    sendQueued,
    SENDING_TIMEOUT_MS,
    type QueuedCapture,
  } from "#lib/capture-queue.ts";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";

  let captures = $state<QueuedCapture[] | null>(null);
  let online = $state(true);
  let now = $state(Date.now());

  async function refresh() {
    captures = await listQueued().catch(() => []);
    now = Date.now();
  }

  onMount(() => {
    online = navigator.onLine;
    void refresh();
    const stop = onQueueChange(() => void refresh());
    const update = () => {
      online = navigator.onLine;
    };
    addEventListener("online", update);
    addEventListener("offline", update);
    return () => {
      stop();
      removeEventListener("online", update);
      removeEventListener("offline", update);
    };
  });

  function firstLine(capture: QueuedCapture) {
    const line = capture.fields.text.trim().split("\n")[0] ?? "";
    return line.length > 120 ? `${line.slice(0, 119)}…` : line;
  }

  const isSending = (capture: QueuedCapture) =>
    capture.sendingSince !== undefined && now - capture.sendingSince < SENDING_TIMEOUT_MS;

  let sendable = $derived((captures ?? []).some((capture) => capture.state !== "rejected"));
</script>

<svelte:head>
  <title>Waiting to be sent · Life Library</title>
</svelte:head>

<h1>Waiting to be sent</h1>

{#if captures === null}
  <p class="hint">Loading…</p>
{:else if captures.length === 0}
  <p>Nothing is waiting. Everything you captured on this device has been sent.</p>
  <p><a href={resolve("/(app)/library")}>Go to your Library</a></p>
{:else}
  <p class="hint">
    These captures are stored on this device. They are sent when you're online and open the app.
  </p>
  {#if online && sendable}
    <p>
      <button type="button" onclick={() => void sendQueued().catch(() => undefined)}>
        Send now
      </button>
    </p>
  {/if}
  <ul>
    {#each captures as capture (capture.id)}
      <li>
        <span class="text">{firstLine(capture)}</span>
        <span class="hint meta">
          <LocalDate
            date={new Date(capture.capturedAt)}
            options={{ dateStyle: "medium", timeStyle: "short" }}
          />
          ·
          {#if capture.state === "signed_out"}
            <span class="problem">
              Couldn't send. <a href={resolve("/(auth)/sign-in")}>Sign in to send</a>
            </span>
          {:else if capture.state === "rejected"}
            <span class="problem">Couldn't send. {capture.message ?? ""}</span>
          {:else if isSending(capture)}
            <span>Sending…</span>
          {:else}
            <span>Waiting</span>
          {/if}
        </span>
        <button
          type="button"
          class="delete"
          aria-label={`Delete "${firstLine(capture)}" from this device`}
          onclick={() => void removeQueued(capture.id)}
        >
          Delete
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.25rem 1rem;
    align-items: center;
    padding: 0.75rem 0;
    border-bottom: 1px solid var(--border);
  }
  .text {
    overflow-wrap: anywhere;
  }
  .meta {
    grid-column: 1;
  }
  .delete {
    grid-column: 2;
    grid-row: 1 / span 2;
    color: var(--danger);
    background: transparent;
    border: 1px solid var(--border);
  }
  .problem {
    color: var(--danger);
  }
</style>
