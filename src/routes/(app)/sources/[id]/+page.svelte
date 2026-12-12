<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import StatusIcon from "#lib/components/StatusIcon.svelte";
  import { reasonMessage, STATUS_LABELS } from "#lib/processing-wording.ts";
  import { SOURCE_KIND_LABELS } from "#lib/source-kinds.ts";
  import { invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let source = $derived(data.source);
  let here = $derived(resolve("/(app)/sources/[id]", { id: source.id }));
  const kinds = Object.entries(SOURCE_KIND_LABELS);
  let extraction = $derived(data.extraction);
  /** Names the action behind the latest run, so "No new Discoveries found" reads right. */
  const RUN_LABELS = { first: "", find_more: "Find more: ", re_extract: "Re-extract: " } as const;
  let active = $derived(
    extraction?.status === "running" ||
      (extraction?.status === "pending" && extraction.reason !== "global_cap_reached")
  );
  // A video saved without its transcript: pasting it is the way forward (UX spec §4).
  let needsTranscript = $derived(
    data.isVideo && extraction?.status === "skipped" && extraction.reason === "content_unsupported"
  );
  // A reason the content could not be read: adding a Discovery by hand is the way forward.
  let unreadable = $derived(
    extraction?.status === "skipped" && (extraction.reason ?? "").startsWith("content_")
  );

  // While the extraction is waiting or running, refresh every 5 s without a full reload.
  $effect(() => {
    if (!active) return;
    const timer = setInterval(() => void invalidate("app:processing"), 5000);
    return () => {
      clearInterval(timer);
    };
  });
</script>

<svelte:head>
  <title>{source.name} · Life Library</title>
</svelte:head>

<p><a href={resolve("/(app)/sources")}>← Sources</a></p>

{#if data.editing || form?.message}
  <form method="POST" action="?/edit" class="panel">
    <h1>Edit Source</h1>
    {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
    <label for="name">Name</label>
    <input
      type="text"
      id="name"
      name="name"
      maxlength="200"
      defaultValue={form?.name ?? source.name}
    />
    <label for="kind">Kind</label>
    <select id="kind" name="kind">
      {#each kinds as [value, label] (value)}
        <option {value} selected={(form?.kind ?? source.kind) === value}>{label}</option>
      {/each}
    </select>
    <label for="url">
      Web address <span class="optional">(optional unless the kind is URL)</span>
    </label>
    <input
      type="text"
      id="url"
      name="url"
      inputmode="url"
      maxlength="2000"
      defaultValue={form?.url ?? source.url ?? ""}
    />
    <p><button type="submit">Save</button> <a href={here}>Cancel</a></p>
  </form>
{:else}
  {#if data.capturedBefore}
    <p class="toast" role="status">
      You captured this on <LocalDate date={data.capturedBefore} />.
    </p>
  {/if}
  <h1 class="name">{source.name}</h1>
  <p class="hint">
    {data.isVideo ? "YouTube video" : SOURCE_KIND_LABELS[source.kind]}{#if source.author}
      · by {source.author}{/if}
  </p>
  {#if source.url}
    <p class="url">
      <a href={source.url} target="_blank" rel="noopener noreferrer external">{source.url}</a>
    </p>
  {/if}
  <p class="actions">
    <a href={resolve(`/(app)/sources/[id]?edit`, { id: source.id })}>Edit</a>
    <a class="button" href={resolve(`/(app)/capture?source=${source.id}`)}>
      Add a Discovery by hand
    </a>
  </p>
{/if}

{#if extraction}
  <section class="extraction" aria-labelledby="extraction-title">
    <h2 id="extraction-title">Extraction</h2>
    {#if extraction.status === "completed"}
      <p class="status-line">
        <StatusIcon status="completed" />
        {RUN_LABELS[extraction.kind]}{#if extraction.discoveryCount === 0}
          No {extraction.kind === "first" ? "" : "new "}Discoveries found.
        {:else}
          {extraction.discoveryCount}
          {extraction.kind === "first" ? "" : "new "}{extraction.discoveryCount === 1
            ? "Discovery"
            : "Discoveries"} found.
        {/if}
      </p>
      {#if extraction.truncated}
        <p class="hint">This was very long, so only its first part was read.</p>
      {/if}
    {:else}
      <p class="status-line" aria-live="polite">
        <StatusIcon status={extraction.status} />
        {RUN_LABELS[extraction.kind]}{STATUS_LABELS[extraction.status]}
      </p>
      {#if needsTranscript}
        <p class="hint">Paste the transcript to get Discoveries from this video.</p>
        <form method="POST" action="?/transcript" class="transcript">
          {#if form?.transcriptMessage}
            <p class="error" role="alert">{form.transcriptMessage}</p>
          {/if}
          <input type="hidden" name="idempotencyKey" value={data.idempotencyKey} />
          <label for="transcript">Transcript</label>
          <textarea
            id="transcript"
            name="transcript"
            rows="6"
            maxlength="500000"
            required
            aria-describedby="transcript-hint"></textarea>
          <p id="transcript-hint" class="hint">
            On YouTube: ⋯ › Show transcript, then copy it here.
          </p>
          <p><button type="submit">Get Discoveries</button></p>
        </form>
      {:else if extraction.reason}<p class="hint">{reasonMessage(extraction.reason)}</p>{/if}
      {#if unreadable}
        <p>
          You can still add what you learned by hand.
          <a href={resolve(`/(app)/capture?source=${source.id}`)}>Add a Discovery by hand</a>
        </p>
      {/if}
      {#if extraction.status === "failed" || extraction.status === "skipped"}
        <form method="POST" action="?/retry" class="retry">
          {#if extraction.reason === "ai_off"}
            <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
          {/if}
          <button class="small" type="submit">Retry</button>
        </form>
      {/if}
    {/if}

    {#if form?.extractionMessage}
      <p class="error" role="alert">{form.extractionMessage}</p>
    {/if}
    {#if data.confirmReextract && !active}
      <div class="panel confirm">
        <p>
          <strong>Re-extract this Source?</strong> It reads the {data.isVideo
            ? "transcript"
            : "page"}
          again and uses part of your monthly AI budget. The Discoveries you already have are kept.
        </p>
        <form method="POST" action="?/reextract" class="actions">
          <button type="submit">Re-extract</button>
          <a href={here}>Cancel</a>
        </form>
      </div>
    {:else if !active}
      <div class="actions">
        {#if extraction.anyCompleted}
          <form method="POST" action="?/findMore">
            <button class="small" type="submit">Find more</button>
          </form>
        {/if}
        <a href={resolve(`/(app)/sources/[id]?reextract`, { id: source.id })}>Re-extract…</a>
      </div>
      {#if extraction.anyCompleted}
        <p class="hint">Find more looks for Discoveries the first reading left out.</p>
      {/if}
    {/if}
  </section>
{/if}

<section aria-labelledby="discoveries-title">
  <h2 id="discoveries-title">Discoveries from this Source</h2>
  {#if data.page.discoveries.length === 0}
    <p class="hint">No Discoveries from this Source yet.</p>
  {:else}
    <ul class="list">
      {#each data.page.discoveries as discovery (discovery.id)}
        <li>
          <a href={resolve("/(app)/discoveries/[id]", { id: discovery.id })}>
            <span class="text">{discovery.text}</span>
            <span class="hint meta">
              <span>{discovery.category.name}</span>
              <span aria-hidden="true">·</span>
              <LocalDate date={discovery.createdAt} />
            </span>
          </a>
        </li>
      {/each}
    </ul>
    {#if data.page.nextCursor}
      <p>
        <a
          href={resolve(`/(app)/sources/[id]?cursor=${encodeURIComponent(data.page.nextCursor)}`, {
            id: source.id,
          })}
        >
          Show older Discoveries
        </a>
      </p>
    {/if}
  {/if}
</section>

<style>
  .status-line {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-weight: 600;
  }
  .retry {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    margin-top: 0.5rem;
  }
  .small {
    padding: 0.25rem 1rem;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
  .name,
  .url {
    overflow-wrap: anywhere;
  }
  h2 {
    font-size: 1.1rem;
    margin-top: 2rem;
  }
  .optional {
    font-weight: 400;
    color: var(--muted);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0.5rem 1.25rem;
    border-radius: 8px;
    background: var(--accent);
    color: #fff;
    font-weight: 600;
    text-decoration: none;
  }
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    border-bottom: 1px solid var(--border);
  }
  .list a {
    display: block;
    padding: 0.75rem 0;
    color: var(--text);
    text-decoration: none;
  }
  .text {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
</style>
