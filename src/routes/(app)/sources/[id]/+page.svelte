<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { SOURCE_KIND_LABELS } from "#lib/source-kinds.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let source = $derived(data.source);
  let here = $derived(resolve("/(app)/sources/[id]", { id: source.id }));
  const kinds = Object.entries(SOURCE_KIND_LABELS);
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
    <input type="text" id="name" name="name" maxlength="200" value={form?.name ?? source.name} />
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
      value={form?.url ?? source.url ?? ""}
    />
    <p><button type="submit">Save</button> <a href={here}>Cancel</a></p>
  </form>
{:else}
  <h1 class="name">{source.name}</h1>
  <p class="hint">{SOURCE_KIND_LABELS[source.kind]}</p>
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
