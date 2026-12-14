<script lang="ts">
  import AskPanel from "#lib/components/AskPanel.svelte";
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { VERDICT_LABELS } from "#lib/verdict-wording.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  const STATUS_LABELS = { unreviewed: "Unreviewed", kept: "Kept", archived: "Archived" } as const;
  const verdicts = Object.entries(VERDICT_LABELS);

  type Key = keyof typeof data.selected;

  /** The current search's address, with some parameters changed or removed. */
  function searchUrl(changes: Partial<Record<Key | "q" | "page", string>>) {
    const current: Record<string, string> = { q: data.query, ...data.selected };
    const query = Object.entries({ ...current, ...changes })
      .filter(([, value]) => value)
      .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
      .join("&");
    return resolve(`/(app)/search?${query}`);
  }

  function labelOf(key: Key, value: string): string {
    switch (key) {
      case "category":
        return data.options.categories.find((c) => c.value === value)?.label ?? value;
      case "source":
        return data.options.sources.find((s) => s.value === value)?.label ?? value;
      case "verdict":
        return VERDICT_LABELS[value as keyof typeof VERDICT_LABELS];
      case "status":
        return STATUS_LABELS[value as keyof typeof STATUS_LABELS];
      case "tag":
        return value;
    }
  }
  const NAMES = {
    category: "Category",
    tag: "Tag",
    source: "Source",
    verdict: "Verdict",
    status: "Status",
  };
  let chips = $derived(
    (Object.entries(data.selected) as Array<[Key, string]>).filter(([, value]) => value !== "")
  );
</script>

<svelte:head>
  <title>Search · Life Library</title>
</svelte:head>

<h1>Search</h1>

<AskPanel ask={data.ask} {form} />

<form method="GET" role="search">
  <label for="q">Search your library</label>
  <div class="row">
    <input type="search" id="q" name="q" value={data.query} maxlength="200" autocomplete="off" />
    <button type="submit">Search</button>
  </div>
  <p class="hint">In English or French; accents don't matter.</p>

  <details open={chips.length > 0}>
    <summary>Filters</summary>
    <div class="filters">
      <label>
        Category
        <select name="category">
          <option value="">Any</option>
          {#each data.options.categories as option (option.value)}
            <option value={option.value} selected={data.selected.category === option.value}>
              {option.label}
            </option>
          {/each}
        </select>
      </label>
      <label>
        Tag
        <select name="tag">
          <option value="">Any</option>
          {#each data.options.tags as option (option.value)}
            <option value={option.value} selected={data.selected.tag === option.value}>
              {option.label}
            </option>
          {/each}
        </select>
      </label>
      <label>
        Source
        <select name="source">
          <option value="">Any</option>
          {#each data.options.sources as option (option.value)}
            <option value={option.value} selected={data.selected.source === option.value}>
              {option.label}
            </option>
          {/each}
        </select>
      </label>
      <label>
        Verdict
        <select name="verdict">
          <option value="">Any</option>
          {#each verdicts as [value, label] (value)}
            <option {value} selected={data.selected.verdict === value}>{label}</option>
          {/each}
        </select>
      </label>
      <label>
        Review status
        <select name="status">
          <option value="">Any</option>
          {#each Object.entries(STATUS_LABELS) as [value, label] (value)}
            <option {value} selected={data.selected.status === value}>{label}</option>
          {/each}
        </select>
      </label>
    </div>
  </details>
</form>

{#if chips.length > 0}
  <ul class="chips" aria-label="Filters in use">
    {#each chips as [key, value] (key)}
      <li>
        <span>{NAMES[key]}: {labelOf(key, value)}</span>
        <a href={searchUrl({ [key]: "" })} aria-label="Remove the {NAMES[key]} filter">×</a>
      </li>
    {/each}
  </ul>
{/if}

{#if data.searched}
  {#if data.results.length === 0}
    <p class="empty">No Discoveries match. Try fewer words or remove a filter.</p>
  {:else}
    <ul class="list">
      {#each data.results as result (result.id)}
        <li>
          <a href={resolve("/(app)/discoveries/[id]", { id: result.id })}>
            <span class="text" class:ai={result.author === "ai"}>
              {#each result.segments as segment, index (index)}{#if segment.match}<mark>
                    {segment.text}
                  </mark>{:else}{segment.text}{/if}{/each}
            </span>
            <span class="hint meta">
              <span>{result.categoryName}</span>
              <span aria-hidden="true">·</span>
              {#if result.sourceName}
                <span class="source">{result.sourceName}</span>
                <span aria-hidden="true">·</span>
              {/if}
              <LocalDate date={result.createdAt} />
              {#if result.closeInMeaning}
                <span aria-hidden="true">·</span>
                <span class="meaning">Close in meaning</span>
              {/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
    <p class="pages">
      {#if data.page > 0}
        <a href={searchUrl({ page: data.page > 1 ? String(data.page - 1) : "" })}>Newer matches</a>
      {/if}
      {#if data.hasMore}
        <a href={searchUrl({ page: String(data.page + 1) })}>More matches</a>
      {/if}
    </p>
  {/if}
{/if}

<style>
  .row {
    display: flex;
    gap: 0.5rem;
  }
  .row input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    margin: 0.25rem 0 0;
    padding: 0.5rem 0.75rem;
    font: inherit;
    color: inherit;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  details {
    margin-top: 1rem;
  }
  summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    align-items: center;
    font-weight: 600;
  }
  .filters {
    display: grid;
    gap: 0 1rem;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  }
  .filters label {
    margin-top: 0.5rem;
  }
  .chips {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0;
    margin: 1rem 0;
  }
  .chips li {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding-left: 0.75rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .chips a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    color: var(--text);
    font-size: 1.25rem;
    text-decoration: none;
  }
  .empty {
    padding: 2rem 0;
  }
  .list {
    list-style: none;
    padding: 0;
    margin: 1rem 0 0;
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
  mark {
    background: light-dark(#fff0a8, #5c4b00);
    color: inherit;
    border-radius: 2px;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .meaning {
    font-style: italic;
  }
  .source {
    overflow-wrap: anywhere;
  }
  .pages {
    display: flex;
    gap: 1.5rem;
  }
</style>
