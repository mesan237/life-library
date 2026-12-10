<script lang="ts">
  import { SOURCE_KIND_LABELS } from "#lib/source-kinds.ts";
  import { youtubeVideoId } from "#lib/youtube.ts";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  const kinds = Object.entries(SOURCE_KIND_LABELS);

  // UX spec §3.3: the transcript field appears for YouTube links. Without
  // JavaScript it is always shown, so the form still works.
  // svelte-ignore state_referenced_locally
  let text = $state(form?.text ?? "");
  let hydrated = $state(false);
  onMount(() => {
    hydrated = true;
  });
  let isVideo = $derived(youtubeVideoId(text) !== null);
</script>

<svelte:head>
  <title>Capture · Life Library</title>
</svelte:head>

<h1>Capture</h1>

<form method="POST">
  {#if form?.message}
    <p class="error" role="alert">{form.message}</p>
  {/if}

  <input type="hidden" name="idempotencyKey" value={form?.idempotencyKey ?? data.idempotencyKey} />

  <label for="text">What did you learn?</label>
  <textarea
    id="text"
    name="text"
    aria-describedby="text-hint"
    rows="6"
    maxlength="10000"
    required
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
        value={form?.sourceName ?? ""}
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
            value={form?.sourceUrl ?? ""}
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
