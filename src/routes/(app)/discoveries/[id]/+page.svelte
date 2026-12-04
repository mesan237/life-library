<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let discovery = $derived(data.discovery);
  let here = $derived(resolve("/(app)/discoveries/[id]", { id: discovery.id }));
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

<section class="review" aria-label="Review">
  <form method="POST" action="?/review">
    <button
      name="status"
      value="kept"
      class="toggle"
      aria-pressed={discovery.reviewStatus === "kept"}
      disabled={discovery.reviewStatus === "kept"}
    >
      {discovery.reviewStatus === "kept" ? "Kept" : "Keep"}
    </button>
    <button
      name="status"
      value="archived"
      class="toggle"
      aria-pressed={discovery.reviewStatus === "archived"}
      disabled={discovery.reviewStatus === "archived"}
    >
      {discovery.reviewStatus === "archived" ? "Archived" : "Archive"}
    </button>
  </form>
  {#if !data.confirmDelete}
    <a class="danger-link" href={resolve(`/(app)/discoveries/[id]?delete`, { id: discovery.id })}>
      Delete…
    </a>
  {/if}
</section>

{#if data.confirmDelete}
  <section class="panel confirm" aria-labelledby="confirm-title">
    <h2 id="confirm-title">Delete this Discovery?</h2>
    <p>Its Claims, Evaluations and Notes are deleted too. The Source stays.</p>
    <form method="POST" action="?/delete">
      <button class="danger" type="submit">Delete Discovery</button>
      <a href={here}>Cancel</a>
    </form>
  </section>
{/if}

<section aria-labelledby="notes-title">
  <h2 id="notes-title">Notes</h2>

  <form method="POST" action="?/addNote" class="add-note">
    {#if form?.noteMessage}<p class="error" role="alert">{form.noteMessage}</p>{/if}
    <label for="new-note">Add a Note</label>
    <textarea id="new-note" name="text" rows="3" maxlength="10000" required
      >{form?.noteText ?? ""}</textarea
    >
    <p><button type="submit">Add Note</button></p>
  </form>

  {#if discovery.notes.length === 0}
    <p class="hint">No Notes yet.</p>
  {:else}
    <ul class="notes">
      {#each discovery.notes as note (note.id)}
        <li>
          {#if data.editingNoteId === note.id || form?.editNoteId === note.id}
            <form method="POST" action="?/editNote">
              {#if form?.editMessage}<p class="error" role="alert">{form.editMessage}</p>{/if}
              <input type="hidden" name="noteId" value={note.id} />
              <label for="edit-{note.id}">Edit Note</label>
              <textarea id="edit-{note.id}" name="text" rows="4" maxlength="10000" required
                >{form?.editText ?? note.text}</textarea
              >
              <p><button type="submit">Save</button> <a href={here}>Cancel</a></p>
            </form>
          {:else}
            <p class="text">{note.text}</p>
            <p class="hint note-actions">
              <LocalDate date={note.updatedAt} />
              {#if note.updatedAt.getTime() !== note.createdAt.getTime()}(edited){/if}
              <a
                href={resolve(`/(app)/discoveries/[id]?editNote=${note.id}`, { id: discovery.id })}
              >
                Edit
              </a>
            </p>
            <form method="POST" action="?/deleteNote">
              <input type="hidden" name="noteId" value={note.id} />
              <button class="link-button" type="submit">Delete Note</button>
            </form>
          {/if}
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
  .review {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    margin-top: 1rem;
  }
  .review form {
    display: flex;
    gap: 0.5rem;
  }
  .toggle {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
  }
  .toggle[aria-pressed="true"] {
    background: var(--accent);
    color: #fff;
    cursor: default;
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
  .notes {
    list-style: none;
    padding: 0;
  }
  .notes li {
    border-left: 3px solid var(--border);
    padding-left: 0.75rem;
    margin-bottom: 1.25rem;
  }
  .note-actions {
    display: flex;
    gap: 0.75rem;
  }
  .link-button {
    background: none;
    color: var(--danger);
    padding: 0;
    min-height: 44px;
    font-weight: 400;
    text-decoration: underline;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
</style>
