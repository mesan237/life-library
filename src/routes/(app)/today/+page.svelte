<script lang="ts">
  // Today (UX spec §7.1): reviews due, the day's Habits, open Actions and the
  // Adoption Queue's size. Each tick is a plain form post, enhanced once the
  // JavaScript has loaded (spec decision 7).
  import CalendarDate from "#lib/components/CalendarDate.svelte";
  import { enhance } from "$app/forms";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let today = $derived(data.today);
  // Consecutive Habits of one Routine form a group; the server sends them in order,
  // ungrouped ones last (UX spec §7.1).
  let groups = $derived(
    today.habits.reduce<Array<{ key: string; name: string | null; habits: typeof today.habits }>>(
      (all, habit) => {
        const key = habit.routine?.id ?? "";
        const last = all.at(-1);
        if (last?.key === key) last.habits.push(habit);
        else all.push({ key, name: habit.routine?.name ?? null, habits: [habit] });
        return all;
      },
      []
    )
  );
  let grouped = $derived(groups.some((group) => group.name !== null));

  const days = [
    { daysAgo: 0, label: "Today", href: resolve("/(app)/today") },
    { daysAgo: 1, label: "Yesterday", href: resolve("/(app)/today?day=1") },
    { daysAgo: 2, label: "2 days ago", href: resolve("/(app)/today?day=2") },
  ] as const;
</script>

<svelte:head>
  <title>Today · Life Library</title>
</svelte:head>

{#snippet tick(action: "habit" | "action", id: string, title: string, done: boolean)}
  <form method="POST" action="?/{action}" use:enhance>
    <input type="hidden" name="practice" value={id} />
    <input type="hidden" name="date" value={today.date} />
    <input type="hidden" name="day" value={today.daysAgo} />
    <input type="hidden" name="done" value={done ? "0" : "1"} />
    <button type="submit" class="tick" role="checkbox" aria-checked={done}>
      <span class="box" aria-hidden="true"></span>
      <span class="label">{title}</span>
    </button>
  </form>
{/snippet}

<header>
  <h1>Today</h1>
  <p class="hint">
    <CalendarDate date={today.date} options={{ weekday: "long", day: "numeric", month: "long" }} />
  </p>
  <nav aria-label="Day" class="days">
    {#each days as day (day.daysAgo)}
      <a href={day.href} aria-current={today.daysAgo === day.daysAgo ? "page" : undefined}>
        {day.label}
      </a>
    {/each}
  </nav>
</header>

{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

{#if !today.hasPractices}
  <p class="empty">
    Nothing here yet. Turn a Discovery into a Practice, or
    <a href={resolve("/(app)/practices/new")}>add one</a>.
  </p>
{:else}
  {#if today.reviewsDue.length > 0}
    <section aria-labelledby="reviews-title" class="panel">
      <h2 id="reviews-title">Reviews due</h2>
      <ul>
        {#each today.reviewsDue as review (review.practiceId)}
          <li>
            Your Experiment with “{review.title}” has ended.
            <a href={resolve("/(app)/practices/[id]/review", { id: review.practiceId })}>
              Review it
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section aria-labelledby="habits-title">
    <h2 id="habits-title">Habits</h2>
    {#if today.habits.length === 0}
      <p class="hint">No Habits scheduled for this day.</p>
    {:else}
      {#each groups as group (group.key)}
        {#if grouped}
          <h3>{group.name ?? "Other Habits"}</h3>
        {/if}
        <ul class="ticks">
          {#each group.habits as habit (habit.id)}
            <li>
              {@render tick("habit", habit.id, habit.title, habit.done)}
              {#if habit.experiment}
                <span class="hint progress">
                  Day {habit.experiment.day} of {habit.experiment.length}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      {/each}
    {/if}
  </section>

  {#if today.actions.length > 0}
    <section aria-labelledby="actions-title">
      <h2 id="actions-title">Actions</h2>
      <ul class="ticks">
        {#each today.actions as action (action.id)}
          <li>{@render tick("action", action.id, action.title, action.done)}</li>
        {/each}
      </ul>
    </section>
  {/if}
{/if}

<p class="links">
  <a href={resolve("/(app)/practices")}>Adoption Queue ({today.queueSize})</a>
  <a href={resolve("/(app)/practices/new")}>Add a Practice</a>
</p>

<style>
  .days {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
    margin: 0.75rem 0 0;
  }
  .days a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .days a[aria-current="page"] {
    font-weight: 600;
    color: var(--text);
    text-decoration: none;
  }
  h2 {
    font-size: 1.1rem;
    margin-top: 1.5rem;
  }
  h3 {
    font-size: 1rem;
    margin: 1rem 0 0.25rem;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .panel h2 {
    margin-top: 0;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .panel li + li {
    margin-top: 0.5rem;
  }
  .ticks li {
    padding: 0.25rem 0;
    border-bottom: 1px solid var(--border);
  }
  .tick {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 48px;
    padding: 0.25rem 0;
    color: var(--text);
    background: none;
    font-weight: 400;
    text-align: left;
  }
  .box {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
  }
  .tick[aria-checked="true"] .box {
    background: var(--accent);
    border-color: var(--accent);
  }
  .tick[aria-checked="true"] .box::after {
    content: "";
    width: 12px;
    height: 22px;
    margin-top: -4px;
    border: solid #fff;
    border-width: 0 4px 4px 0;
    transform: rotate(45deg);
  }
  .label {
    overflow-wrap: anywhere;
  }
  .progress {
    display: block;
    margin: 0 0 0.25rem calc(44px + 0.75rem);
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    margin-top: 2rem;
  }
  .links a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
</style>
