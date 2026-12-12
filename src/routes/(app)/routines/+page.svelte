<script lang="ts">
  // Routines (UX spec §7.7): rename, reorder with up and down buttons, delete,
  // and add. A Habit joins a Routine from its Practice page.
  import { PRACTICE_STATE_LABELS } from "#lib/practice-wording.ts";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let here = resolve("/(app)/routines");
</script>

<svelte:head>
  <title>Routines · Life Library</title>
</svelte:head>

<p><a href={resolve("/(app)/practices")}>← Practices</a></p>
<h1>Routines</h1>
<p class="hint">Habits done together, in order. Today shows each Routine's Habits together.</p>
{#if page.url.searchParams.has("deleted")}
  <p class="toast" role="status">Routine deleted. Its Habits stay.</p>
{/if}
{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

{#if data.routines.length === 0}
  <p>No Routines yet.</p>
{:else}
  <ol class="routines">
    {#each data.routines as routine, index (routine.id)}
      <li class="panel">
        {#if data.renaming === routine.id || form?.renameId === routine.id}
          <form method="POST" action="?/rename" class="rename">
            <input type="hidden" name="routine" value={routine.id} />
            <label for="name-{routine.id}">Name</label>
            <input
              type="text"
              id="name-{routine.id}"
              name="name"
              maxlength="60"
              required
              autocomplete="off"
              defaultValue={form?.renameId === routine.id ? form.name : routine.name}
            />
            <p class="actions"><button type="submit">Save</button> <a href={here}>Cancel</a></p>
          </form>
        {:else}
          <div class="head">
            <h2>{routine.name}</h2>
            <form method="POST" action="?/move" class="moves">
              <input type="hidden" name="routine" value={routine.id} />
              <button
                class="secondary"
                name="direction"
                value="up"
                disabled={index === 0}
                aria-label="Move {routine.name} up"
              >
                ↑
              </button>
              <button
                class="secondary"
                name="direction"
                value="down"
                disabled={index === data.routines.length - 1}
                aria-label="Move {routine.name} down"
              >
                ↓
              </button>
            </form>
          </div>
        {/if}

        {#if routine.habits.length === 0}
          <p class="hint">No Habits yet. Add one from its Practice page.</p>
        {:else}
          <ol class="habits">
            {#each routine.habits as habit, position (habit.id)}
              <li>
                <a href={resolve("/(app)/practices/[id]", { id: habit.id })}>{habit.title}</a>
                {#if habit.state !== "experimenting" && habit.state !== "established"}
                  <span class="hint">{PRACTICE_STATE_LABELS[habit.state]}</span>
                {/if}
                <form method="POST" action="?/moveHabit" class="moves">
                  <input type="hidden" name="practice" value={habit.id} />
                  <button
                    class="secondary"
                    name="direction"
                    value="up"
                    disabled={position === 0}
                    aria-label="Move {habit.title} up"
                  >
                    ↑
                  </button>
                  <button
                    class="secondary"
                    name="direction"
                    value="down"
                    disabled={position === routine.habits.length - 1}
                    aria-label="Move {habit.title} down"
                  >
                    ↓
                  </button>
                </form>
              </li>
            {/each}
          </ol>
        {/if}

        {#if data.confirmDelete === routine.id}
          <div class="confirm" role="group" aria-labelledby="confirm-{routine.id}">
            <p id="confirm-{routine.id}">
              Delete the Routine “{routine.name}”? Its Habits stay.
            </p>
            <form method="POST" action="?/delete" class="actions">
              <input type="hidden" name="routine" value={routine.id} />
              <button class="danger" type="submit">Delete Routine</button>
              <a href={here}>Cancel</a>
            </form>
          </div>
        {:else}
          <p class="actions">
            <a href="{here}?rename={routine.id}">Rename</a>
            <a class="danger-link" href="{here}?delete={routine.id}">Delete…</a>
          </p>
        {/if}
      </li>
    {/each}
  </ol>
{/if}

<form method="POST" action="?/create" class="add">
  <h2>Add a Routine</h2>
  <label for="new-name">Name</label>
  <input
    type="text"
    id="new-name"
    name="name"
    maxlength="60"
    required
    autocomplete="off"
    placeholder="Evening"
    defaultValue={form?.renameId ? "" : (form?.name ?? "")}
  />
  <p class="actions"><button type="submit">Add Routine</button></p>
</form>

<style>
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  h2 {
    font-size: 1.1rem;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .add h2 {
    margin-top: 2rem;
  }
  .habits li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.25rem 0;
    border-bottom: 1px solid var(--border);
  }
  .habits li a {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .moves {
    display: flex;
    gap: 0.25rem;
  }
  .moves button {
    min-width: 44px;
    padding: 0.25rem 0.5rem;
  }
  .moves button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
  .actions a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
  .danger-link {
    color: var(--danger);
  }
  .danger {
    background: var(--danger);
  }
</style>
