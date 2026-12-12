<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  const discoveries = (count: number) =>
    `${String(count)} ${count === 1 ? "Discovery" : "Discoveries"}`;
</script>

<svelte:head>
  <title>Categories · Life Library</title>
</svelte:head>

<p><a href={resolve("/(app)/library")}>← Library</a></p>

<h1>Categories</h1>

{#if data.deleted !== null}
  <p class="toast" role="status">
    Deleted “{data.deleted}”.
    {#if data.moved}{discoveries(data.moved)} moved to Uncategorized.{/if}
  </p>
{/if}
{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

{#if data.confirmDelete}
  {@const category = data.confirmDelete}
  <section class="panel confirm" aria-labelledby="confirm-title">
    <h2 id="confirm-title">Delete “{category.name}”?</h2>
    <p>
      {#if category.discoveryCount === 0}
        It has no Discoveries.
      {:else if category.discoveryCount === 1}
        Its 1 Discovery moves to Uncategorized.
      {:else}
        Its {category.discoveryCount} Discoveries move to Uncategorized.
      {/if}
    </p>
    <form method="POST" action="?/delete">
      <input type="hidden" name="categoryId" value={category.id} />
      <button class="danger" type="submit">Delete Category</button>
      <a href={resolve("/(app)/categories")}>Cancel</a>
    </form>
  </section>
{/if}

<ul class="list">
  {#each data.categories as category (category.id)}
    <li>
      {#if !category.isUncategorized && (data.renamingId === category.id || form?.renameId === category.id)}
        <form method="POST" action="?/rename" class="inline">
          {#if form?.renameMessage}<p class="error" role="alert">{form.renameMessage}</p>{/if}
          <input type="hidden" name="categoryId" value={category.id} />
          <label for="rename-{category.id}">Rename “{category.name}”</label>
          <input
            type="text"
            id="rename-{category.id}"
            name="name"
            defaultValue={form?.renameName ?? category.name}
            maxlength="50"
            required
          />
          <p>
            <button type="submit">Save</button> <a href={resolve("/(app)/categories")}>Cancel</a>
          </p>
        </form>
      {:else}
        <span class="name">{category.name}</span>
        <span class="hint">{discoveries(category.discoveryCount)}</span>
        {#if category.isUncategorized}
          <span class="hint">Can't be renamed or deleted</span>
        {:else}
          <span class="actions">
            <a href={resolve(`/(app)/categories?rename=${category.id}`)}>Rename</a>
            <a class="danger-link" href={resolve(`/(app)/categories?delete=${category.id}`)}>
              Delete…
            </a>
          </span>
        {/if}
      {/if}
    </li>
  {/each}
</ul>

<form method="POST" action="?/add" class="add">
  {#if form?.addMessage}<p class="error" role="alert">{form.addMessage}</p>{/if}
  <label for="new-category">Add a Category</label>
  <div class="row">
    <input
      type="text"
      id="new-category"
      name="name"
      defaultValue={form?.addName ?? ""}
      maxlength="50"
      required
    />
    <button type="submit">Add</button>
  </div>
</form>

<style>
  h2 {
    font-size: 1.1rem;
    margin-top: 0;
  }
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .actions {
    margin-left: auto;
    display: flex;
    gap: 1rem;
  }
  .actions a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .inline {
    flex: 1;
  }
  .add {
    margin-top: 1.5rem;
  }
  .row {
    display: flex;
    gap: 0.5rem;
  }
  .row input {
    flex: 1;
    min-width: 0;
    margin: 0;
  }
  .danger-link {
    color: var(--danger);
  }
  .danger {
    background: var(--danger);
  }
  .confirm form {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
</style>
