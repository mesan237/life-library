<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let discovery = $derived(data.discovery);
</script>

<svelte:head>
  <title>Discovery · Life Library</title>
</svelte:head>

{#if data.justCaptured}
  <p class="toast" role="status">Captured.</p>
{/if}

<p><a href={resolve("/(app)/library")}>← Library</a></p>

<article>
  {#if discovery.author === "user"}
    <h1 class="label">You wrote</h1>
    <p class="text">{discovery.text}</p>
  {:else}
    <h1 class="label">AI</h1>
    <div class="panel ai"><p class="text">{discovery.text}</p></div>
  {/if}
  <p class="hint">Captured <LocalDate date={discovery.createdAt} /></p>
</article>

<section aria-labelledby="notes-title">
  <h2 id="notes-title">Notes</h2>
  {#if discovery.notes.length === 0}
    <p class="hint">No Notes yet.</p>
  {:else}
    <ul class="notes">
      {#each discovery.notes as note (note.id)}
        <li>
          <p class="text">{note.text}</p>
          <p class="hint"><LocalDate date={note.createdAt} /></p>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .label {
    font-size: 0.9rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin-bottom: 0.25rem;
  }
  .text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 1.1rem;
    margin: 0;
  }
  h2 {
    font-size: 1.1rem;
    margin-top: 2rem;
  }
  .notes {
    list-style: none;
    padding: 0;
  }
  .notes li {
    border-left: 3px solid var(--border);
    padding-left: 0.75rem;
    margin-bottom: 1rem;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
</style>
