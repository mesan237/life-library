<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import QuotaNotice from "#lib/components/QuotaNotice.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();

  const labels = {
    unreviewed: "Unreviewed",
    kept: "Kept",
    archived: "Archived",
    all: "All",
  } as const;
  const tabs = ["unreviewed", "kept", "archived", "all"] as const;
  const count = (tab: (typeof tabs)[number]) => (tab === "all" ? data.total : data.counts[tab]);
</script>

<svelte:head>
  <title>Library · Life Library</title>
</svelte:head>

<div class="heading">
  <h1>Library</h1>
  <nav class="sections" aria-label="Organise">
    <a href={resolve("/(app)/sources")}>Sources</a>
    <a href={resolve("/(app)/categories")}>Categories</a>
  </nav>
</div>

{#if data.quotaNotice}
  <p class="panel quota" role="status">
    <QuotaNotice {...data.quotaNotice} />
    <a href={resolve("/(app)/settings")}>Settings</a>
  </p>
{/if}

{#if data.justDeleted}
  <p class="toast" role="status">Discovery deleted.</p>
{/if}
{#if data.deletionCancelled}
  <p class="toast" role="status">Deletion cancelled. Your account stays as it was.</p>
{/if}

{#if data.total === 0}
  <div class="empty">
    <p>Nothing here yet. Capture something you learned today.</p>
    <a class="button" href={resolve("/(app)/capture")}>Capture</a>
  </div>
{:else}
  <nav class="tabs" aria-label="Review status">
    {#each tabs as tab (tab)}
      <a
        href={resolve(`/(app)/library?status=${tab}`)}
        aria-current={data.tab === tab ? "page" : undefined}
      >
        {labels[tab]} <span class="count">{count(tab)}</span>
      </a>
    {/each}
  </nav>

  {#if data.page.discoveries.length === 0}
    <p class="hint empty-tab">No {labels[data.tab].toLowerCase()} Discoveries.</p>
  {:else}
    <ul class="list">
      {#each data.page.discoveries as discovery (discovery.id)}
        <li>
          <a href={resolve("/(app)/discoveries/[id]", { id: discovery.id })}>
            <span class="text" class:ai={discovery.author === "ai"}>{discovery.text}</span>
            <span class="hint meta">
              {#if discovery.highestRisk}<RiskBadge level={discovery.highestRisk} />{/if}
              <span>{discovery.category.name}</span>
              <span aria-hidden="true">·</span>
              {#if discovery.sourceName}
                <span class="source">{discovery.sourceName}</span>
                <span aria-hidden="true">·</span>
              {/if}
              <LocalDate date={discovery.createdAt} />
            </span>
          </a>
          <form method="POST" action={`?/review&status=${data.tab}`} class="row-actions">
            <input type="hidden" name="discoveryId" value={discovery.id} />
            {#if discovery.reviewStatus !== "kept"}
              <button class="small" name="status" value="kept">Keep</button>
            {/if}
            {#if discovery.reviewStatus !== "archived"}
              <button class="small" name="status" value="archived">Archive</button>
            {/if}
          </form>
        </li>
      {/each}
    </ul>
    {#if data.page.nextCursor}
      <p>
        <a
          href={resolve(
            `/(app)/library?status=${data.tab}&cursor=${encodeURIComponent(data.page.nextCursor)}`
          )}
        >
          Show older Discoveries
        </a>
      </p>
    {/if}
  {/if}
{/if}

<style>
  .heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
  }
  .sections {
    display: flex;
    gap: 1rem;
  }
  .source {
    overflow-wrap: anywhere;
  }
  .heading a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tabs {
    display: flex;
    gap: 0.25rem;
    overflow-x: auto;
    border-bottom: 1px solid var(--border);
    margin-bottom: 0.5rem;
  }
  .tabs a {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 44px;
    padding: 0 0.75rem;
    color: var(--text);
    text-decoration: none;
    white-space: nowrap;
  }
  .tabs a[aria-current="page"] {
    font-weight: 700;
    border-bottom: 3px solid var(--accent);
  }
  .count {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border-bottom: 1px solid var(--border);
  }
  .list a {
    flex: 1;
    min-width: 0;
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
  .row-actions {
    display: flex;
    gap: 0.25rem;
  }
  .small {
    padding: 0.25rem 0.75rem;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    font-weight: 500;
  }
  .empty {
    text-align: center;
    padding: 3rem 1rem;
  }
  .empty-tab {
    padding: 2rem 0;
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
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
</style>
