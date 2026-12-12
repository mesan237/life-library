<script lang="ts">
  // Experiment review (UX spec §7.6). The adjust fields show once "Adjust and try
  // again" is chosen, with CSS only, so the form works before the JavaScript loads.
  import CalendarDate from "#lib/components/CalendarDate.svelte";
  import WeekdayFields from "#lib/components/WeekdayFields.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let practice = $derived(data.practice);
  let progress = $derived(data.progress);
  let back = $derived(resolve("/(app)/practices/[id]", { id: practice.id }));

  const choices = [
    {
      value: "integrated",
      label: "Keep it",
      hint: "It becomes an Established Habit and no longer counts toward your limit.",
    },
    {
      value: "adjusted",
      label: "Adjust and try again",
      hint: "Change the schedule or the title, and start a new Experiment.",
    },
    {
      value: "dropped",
      label: "Drop it",
      hint: "It stops appearing on Today. You can put it back in the Adoption Queue later.",
    },
  ] as const;
</script>

<svelte:head>
  <title>Review · {practice.title} · Life Library</title>
</svelte:head>

<p><a href={back}>← {practice.title}</a></p>

<form method="POST" action="?/review">
  <h1>How did “{practice.title}” go?</h1>
  {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

  <p>
    <CalendarDate date={progress.startDate} /> to <CalendarDate date={progress.endDate} />
    {#if !progress.reviewDue}<span class="hint">(ends early)</span>{/if}
  </p>
  <p class="count">done on {progress.doneDays} of {progress.scheduledDays} scheduled days</p>
  {#if practice.why}
    <p class="label">You wrote</p>
    <p class="why">{practice.why}</p>
  {/if}

  <label for="note">What did you notice? <span class="optional">(optional)</span></label>
  <textarea id="note" name="note" rows="3" maxlength="1000" defaultValue={form?.note ?? ""}
  ></textarea>

  <fieldset class="choices">
    <legend>What next?</legend>
    {#each choices as choice (choice.value)}
      <label class="choice">
        <input
          type="radio"
          name="outcome"
          value={choice.value}
          required
          defaultChecked={form?.outcome === choice.value}
        />
        <span>
          <strong>{choice.label}</strong>
          <span class="hint">{choice.hint}</span>
        </span>
      </label>
    {/each}
  </fieldset>

  <fieldset class="adjust">
    <legend>The new Experiment</legend>
    <label for="title">Title</label>
    <input
      type="text"
      id="title"
      name="title"
      maxlength="120"
      autocomplete="off"
      defaultValue={form?.title ?? practice.title}
      aria-describedby="title-hint"
    />
    <p id="title-hint" class="hint">
      A new title is checked for risk first; the new Experiment starts once that's done.
    </p>
    <p class="label" id="schedule-label">Schedule</p>
    <WeekdayFields
      weekdays={form?.weekdays ?? practice.weekdays ?? []}
      describedBy="schedule-label"
    />
    <label for="experiment-days">Experiment length (days)</label>
    <input
      type="number"
      id="experiment-days"
      name="experimentDays"
      min={data.days.min}
      max={data.days.max}
      step="1"
      defaultValue={form?.experimentDays ?? String(progress.length)}
      aria-describedby="days-hint"
    />
    <p id="days-hint" class="hint">7 to 60 days, starting today.</p>
  </fieldset>

  <p class="actions">
    <button type="submit">Save review</button>
    <a href={back}>Cancel</a>
  </p>
</form>

<style>
  h1 {
    overflow-wrap: anywhere;
  }
  .count {
    font-weight: 600;
  }
  .label {
    font-weight: 600;
    margin-bottom: 0.25rem;
  }
  .why {
    margin-top: 0;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 1.5rem 0 0;
  }
  legend {
    font-weight: 600;
    padding: 0;
  }
  .choice {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0;
    font-weight: 400;
  }
  .choice input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0.15rem 0 0;
  }
  .choice .hint {
    display: block;
  }
  /* Shown only for "Adjust and try again" (no JavaScript needed). */
  .adjust {
    display: none;
  }
  form:has(input[name="outcome"][value="adjusted"]:checked) .adjust {
    display: block;
  }
  input[type="number"] {
    display: block;
    width: 8rem;
    min-height: 44px;
    margin-top: 0.25rem;
    padding: 0.5rem 0.75rem;
    font: inherit;
    color: inherit;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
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
    margin-top: 1.5rem;
  }
</style>
