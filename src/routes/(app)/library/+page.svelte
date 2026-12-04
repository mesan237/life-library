<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Library · Life Library</title>
</svelte:head>

<h1>Library</h1>

{#if data.page.discoveries.length === 0 && data.isFirstPage}
  <div class="empty">
    <p>Nothing here yet. Capture something you learned today.</p>
    <a class="button" href={resolve("/(app)/capture")}>Capture</a>
  </div>
{:else}
  <ul class="list">
    {#each data.page.discoveries as discovery (discovery.id)}
      <li>
        <a href={resolve("/(app)/discoveries/[id]", { id: discovery.id })}>
          <span class="text" class:ai={discovery.author === "ai"}>{discovery.text}</span>
          <span class="hint"><LocalDate date={discovery.createdAt} /></span>
        </a>
      </li>
    {/each}
  </ul>
  {#if data.page.nextCursor}
    <p>
      <a href={resolve(`/(app)/library?cursor=${encodeURIComponent(data.page.nextCursor)}`)}>
        Show older Discoveries
      </a>
    </p>
  {/if}
{/if}

<style>
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list a {
    display: block;
    padding: 0.75rem 0;
    border-bottom: 1px solid var(--border);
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
  .empty {
    text-align: center;
    padding: 3rem 1rem;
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
</style>
