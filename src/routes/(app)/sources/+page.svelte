<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { SOURCE_KIND_LABELS } from "#lib/source-kinds.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const discoveries = (count: number) =>
    `${String(count)} ${count === 1 ? "Discovery" : "Discoveries"}`;
</script>

<svelte:head>
  <title>Sources · Life Library</title>
</svelte:head>

<p><a href={resolve("/(app)/library")}>← Library</a></p>

<h1>Sources</h1>

{#if data.sources.length === 0}
  <p class="hint">
    No Sources yet. When you capture something, you can say where you learned it: a person, a book,
    a web page.
  </p>
{:else}
  <ul class="list">
    {#each data.sources as source (source.id)}
      <li>
        <a href={resolve("/(app)/sources/[id]", { id: source.id })}>
          <span class="name">{source.name}</span>
          <span class="hint meta">
            <span>{SOURCE_KIND_LABELS[source.kind]}</span>
            <span aria-hidden="true">·</span>
            <span>{discoveries(source.discoveryCount)}</span>
            <span aria-hidden="true">·</span>
            <span>Last used <LocalDate date={source.lastUsedAt} /></span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
{/if}

<style>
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
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
</style>
