<script lang="ts">
  import { enqueue, fieldsFromForm, SYNC_TAG } from "#lib/capture-queue.ts";
  import { captureTextFromShare, readShare } from "#lib/share.ts";
  import { SOURCE_KIND_LABELS } from "#lib/source-kinds.ts";
  import { youtubeVideoId } from "#lib/youtube.ts";
  import { resolve } from "$app/paths";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { onMount, tick } from "svelte";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  const kinds = Object.entries(SOURCE_KIND_LABELS);

  // UX spec §3.3: the transcript field appears for YouTube links. Without
  // JavaScript it is always shown, so the form still works.
  // Ticket 20: the Android share target opens Capture with ?title=&text=&url=. It is read
  // from the address, not the server, so a share also fills the copy kept for offline use.
  // Nothing takes focus, so the keyboard stays closed (UX spec §3.3).
  const shared = readShare(page.url.searchParams);
  // svelte-ignore state_referenced_locally
  let text = $state(form?.text ?? (shared ? captureTextFromShare(shared) : ""));
  let hydrated = $state(false);
  // svelte-ignore state_referenced_locally
  let idempotencyKey = $state(form?.idempotencyKey ?? data.idempotencyKey);
  // "?saved": the service worker kept a capture whose send failed (see src/service-worker).
  let savedOnDevice = $state(page.url.searchParams.has("saved"));
  let textBox: HTMLTextAreaElement | undefined = $state();

  onMount(() => {
    hydrated = true;
    // A page kept for offline use is shown many times: each showing gets its own key,
    // unless this is the same form coming back with an error.
    if (!form) idempotencyKey = crypto.randomUUID();
  });
  let isVideo = $derived(youtubeVideoId(text) !== null);

  type SyncRegistration = ServiceWorkerRegistration & {
    sync?: { register(tag: string): Promise<void> };
  };

  // UX spec §3.3, offline: stay on Capture, clear the box, say it is kept on the device.
  async function captureOffline(event: SubmitEvent) {
    if (navigator.onLine) return;
    event.preventDefault();
    const formElement = event.currentTarget as HTMLFormElement;
    try {
      await enqueue(fieldsFromForm(new FormData(formElement)), data.userId);
    } catch {
      // No IndexedDB (some private modes): let the browser try, and the service worker keep it.
      formElement.submit();
      return;
    }
    if ("serviceWorker" in navigator) {
      // Background Sync (Chrome, Android) sends it even if the app is closed by then.
      navigator.serviceWorker.ready
        .then((registration) => (registration as SyncRegistration).sync?.register(SYNC_TAG))
        .catch(() => undefined);
    }
    formElement.reset();
    text = "";
    idempotencyKey = crypto.randomUUID();
    savedOnDevice = false;
    // Leave the share's address, so reopening the page doesn't fill it again.
    if (shared) void goto(resolve("/(app)/capture"), { shallow: true, replace: true, state: {} });
    await tick();
    savedOnDevice = true;
    textBox?.focus();
  }
</script>

<svelte:head>
  <title>Capture · Life Library</title>
</svelte:head>

<h1>Capture</h1>

{#if savedOnDevice}
  <p class="toast" role="status">Saved on this device. It will be sent when you're back online.</p>
{/if}

<form method="POST" onsubmit={captureOffline}>
  {#if form?.message}
    <p class="error" role="alert">{form.message}</p>
  {/if}

  <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

  <label for="text">What did you learn?</label>
  <textarea
    id="text"
    name="text"
    aria-describedby="text-hint"
    rows="6"
    maxlength="10000"
    required
    bind:this={textBox}
    bind:value={text}></textarea>
  <p id="text-hint" class="hint">
    Write it in your own words, or paste a link to an article, a PDF or a YouTube video.
  </p>

  {#if isVideo || !hydrated}
    <label for="transcript">Transcript <span class="optional">(optional)</span></label>
    <textarea
      id="transcript"
      name="transcript"
      rows="6"
      maxlength="500000"
      aria-describedby="transcript-hint">{form?.transcript ?? ""}</textarea
    >
    <p id="transcript-hint" class="hint">
      For YouTube links. Paste the video's transcript to get Discoveries from it. On YouTube: ⋯ ›
      Show transcript.
    </p>
  {/if}

  <fieldset class="source">
    <legend>Source <span class="optional">(optional)</span></legend>
    {#if data.presetSource}
      <input type="hidden" name="sourceId" value={data.presetSource.id} />
      <p class="preset">
        <strong>{data.presetSource.name}</strong>
        <a href={resolve("/(app)/capture")}>Change</a>
      </p>
    {:else}
      <label for="source-name">Where did you learn it?</label>
      <input
        type="text"
        id="source-name"
        name="sourceName"
        list="source-names"
        autocomplete="off"
        maxlength="200"
        defaultValue={form?.sourceName ?? ""}
        aria-describedby="source-hint"
      />
      <datalist id="source-names">
        {#each data.sourceNames as name (name)}
          <option value={name}></option>
        {/each}
      </datalist>
      <p id="source-hint" class="hint">
        Pick one of your Sources as you type, or name a new one, such as a person or a book.
      </p>
      <div class="new-source">
        <div>
          <label for="source-kind">Kind, if it's new</label>
          <select id="source-kind" name="sourceKind">
            {#each kinds as [value, label] (value)}
              <option {value} selected={(form?.sourceKind ?? "person") === value}>{label}</option>
            {/each}
          </select>
        </div>
        <div>
          <label for="source-url">Web address <span class="optional">(optional)</span></label>
          <input
            type="text"
            id="source-url"
            name="sourceUrl"
            inputmode="url"
            maxlength="2000"
            defaultValue={form?.sourceUrl ?? ""}
          />
        </div>
      </div>
    {/if}
  </fieldset>

  <label for="note">Note <span class="optional">(optional)</span></label>
  <textarea id="note" name="note" rows="3" maxlength="10000" aria-describedby="note-hint"
    >{form?.note ?? ""}</textarea
  >
  <p id="note-hint" class="hint">Your own thoughts, kept beside the idea.</p>

  <p><button type="submit">Capture</button></p>
</form>

<style>
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
  .source {
    border: 1px solid var(--border);
    border-radius: 8px;
    margin: 1rem 0 0;
    padding: 0 1rem 1rem;
  }
  .source legend {
    font-weight: 600;
    padding: 0 0.25rem;
  }
  .preset {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    min-height: 44px;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .new-source {
    display: grid;
    gap: 0 1rem;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  }
  .optional {
    font-weight: 400;
    color: var(--muted);
  }
</style>
