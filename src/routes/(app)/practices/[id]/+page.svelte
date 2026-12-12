<script lang="ts">
  import CalendarDate from "#lib/components/CalendarDate.svelte";
  import PracticeFields from "#lib/components/PracticeFields.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import WeekdayFields from "#lib/components/WeekdayFields.svelte";
  import {
    NOT_SUPPORTED_MESSAGE,
    PRACTICE_KIND_LABELS,
    PRACTICE_STATE_LABELS,
    RISK_UNCHECKED_MESSAGE,
    scheduleText,
  } from "#lib/practice-wording.ts";
  import { reasonMessage } from "#lib/processing-wording.ts";
  import { ELEVATED_MESSAGE, HIGH_MESSAGE, HIGH_TITLE } from "#lib/risk-wording.ts";
  import { invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let practice = $derived(data.practice);
  let here = $derived(resolve("/(app)/practices/[id]", { id: practice.id }));
  let queued = $derived(practice.state === "queued");
  let adoptedHabit = $derived(
    practice.state === "experimenting" || practice.state === "established"
  );
  let adoptedAction = $derived(practice.state === "open" || practice.state === "done");
  let risk = $derived(data.risk);
  let check = $derived(practice.riskCheck);
  // Waiting or running, and not paused by the global cap: refresh every 5 s until it finishes.
  let checking = $derived(
    check.status === "running" || (check.status === "pending" && check.reason === null)
  );

  $effect(() => {
    if (!checking) return;
    const timer = setInterval(() => void invalidate("app:practice"), 5000);
    return () => {
      clearInterval(timer);
    };
  });
</script>

<svelte:head>
  <title>{practice.title} · Life Library</title>
</svelte:head>

<p><a href={resolve("/(app)/practices")}>← Practices</a></p>

{#if (data.editing || form?.message) && queued}
  <form method="POST" action="?/edit" class="panel">
    <h1>Edit Practice</h1>
    {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
    <PracticeFields
      values={{
        kind: form?.kind ?? practice.kind,
        title: form?.title ?? practice.title,
        why: form?.why ?? practice.why ?? "",
        weekdays: form?.weekdays ?? practice.weekdays ?? [1, 2, 3, 4, 5, 6, 7],
      }}
    />
    <p class="actions"><button type="submit">Save</button> <a href={here}>Cancel</a></p>
  </form>
{:else}
  {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
  {#if data.adopted}
    <p class="toast" role="status">
      {practice.kind === "habit" ? "Experiment started." : "Action adopted."}
    </p>
  {/if}
  {#if data.scheduled}
    <p class="toast" role="status">Schedule changed. It applies from today.</p>
  {/if}
  {#if data.reviewed === "integrated"}
    <p class="toast" role="status">It's now an Established Habit.</p>
  {:else if data.reviewed === "adjusted"}
    <p class="toast" role="status">
      {data.progress?.waitingForRiskCheck
        ? "Saved. The new Experiment starts once the new title's risk is checked."
        : "A new Experiment has started."}
    </p>
  {:else if data.reviewed === "dropped"}
    <p class="toast" role="status">Dropped. It no longer appears on Today.</p>
  {/if}
  {#if data.routineSaved}
    <p class="toast" role="status">Routine saved.</p>
  {/if}
  {#if data.stopped}
    <p class="toast" role="status">Stopped. It no longer appears on Today.</p>
  {/if}
  {#if data.requeued}
    <p class="toast" role="status">Back in the Adoption Queue.</p>
  {/if}
  {#if risk?.level === "high"}
    <div class="panel high" role="note">
      <p><strong>{HIGH_TITLE}</strong> {HIGH_MESSAGE}</p>
    </div>
  {/if}
  <h1 class="title">{practice.title}</h1>
  <p class="hint">
    {PRACTICE_KIND_LABELS[practice.kind]} · {PRACTICE_STATE_LABELS[practice.state]}
  </p>
  {#if practice.state === "experimenting"}
    <p class="hint">You can change the title when you review the Experiment.</p>
  {/if}

  <section class="risk" aria-label="Risk">
    {#if risk && risk.level !== "low"}
      <p><RiskBadge level={risk.level} /></p>
      {#if risk.level === "elevated"}<p class="hint">{ELEVATED_MESSAGE}</p>{/if}
    {/if}
    {#if checking}
      <p class="hint" aria-live="polite">Checking risk…</p>
    {:else if check.status === "pending"}
      <p class="hint">{reasonMessage(check.reason)}</p>
    {:else if check.status === "failed" || check.status === "skipped"}
      <p class="hint">{RISK_UNCHECKED_MESSAGE} {reasonMessage(check.reason)}</p>
      <form method="POST" action="?/retryRiskCheck" class="actions">
        {#if check.reason === "ai_off"}
          <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
        {/if}
        <button class="small" type="submit">Retry</button>
      </form>
    {/if}
    {#if risk?.notSupported}
      <p class="warning" role="note">{NOT_SUPPORTED_MESSAGE}</p>
    {/if}
  </section>

  <dl>
    {#if data.progress?.waitingForRiskCheck}
      <dt>Experiment</dt>
      <dd>
        {data.progress.length} days, starting once the new title's risk is checked.
      </dd>
    {:else if data.progress}
      <dt>Experiment</dt>
      <dd>
        <CalendarDate date={data.progress.startDate} /> to
        <CalendarDate date={data.progress.endDate} />
      </dd>
      <dd class="progress">
        Day {data.progress.day} of {data.progress.length} · done on {data.progress.doneDays} of
        {data.progress.scheduledDays} scheduled days
      </dd>
    {:else if data.record}
      <dt>Record</dt>
      <dd>
        Done on {data.record.doneDays} of the last {data.record.scheduledDays} scheduled days
      </dd>
    {/if}
    {#if practice.weekdays}
      <dt>Schedule</dt>
      <dd>{scheduleText(practice.weekdays)}</dd>
    {/if}
    {#if practice.why}
      <dt>Why</dt>
      <dd class="why">{practice.why}</dd>
    {/if}
    {#if data.discovery}
      <dt>From</dt>
      <dd>
        <a class="quote" href={resolve("/(app)/discoveries/[id]", { id: data.discovery.id })}>
          {data.discovery.text}
        </a>
      </dd>
    {:else if practice.discoveryDeleted}
      <dt>From</dt>
      <dd class="hint">From a deleted Discovery</dd>
    {/if}
  </dl>

  {#if queued}
    <p class="actions">
      <a class="button" href={resolve("/(app)/practices/[id]/adopt", { id: practice.id })}>Adopt</a>
      <a href={resolve("/(app)/practices/[id]?edit", { id: practice.id })}>Edit</a>
    </p>
  {/if}

  {#if data.progress && !data.progress.waitingForRiskCheck}
    {#if data.progress.reviewDue}
      <p class="panel due">
        Your Experiment has ended.
        <a class="button" href={resolve("/(app)/practices/[id]/review", { id: practice.id })}>
          Review it
        </a>
      </p>
    {:else}
      <p class="actions">
        <a href={resolve("/(app)/practices/[id]/review", { id: practice.id })}>Review now</a>
      </p>
    {/if}
  {/if}

  {#if adoptedHabit}
    {#if data.changingSchedule || form?.scheduleForm}
      <form method="POST" action="?/schedule" class="panel">
        <h2>Change schedule</h2>
        <p class="hint" id="schedule-hint">
          The new schedule applies from today. Past days keep the schedule they had.
        </p>
        <WeekdayFields
          weekdays={form?.weekdays ?? practice.weekdays ?? []}
          describedBy="schedule-hint"
        />
        <p class="actions">
          <button type="submit">Save schedule</button> <a href={here}>Cancel</a>
        </p>
      </form>
    {:else}
      <p class="actions">
        <a href={resolve("/(app)/practices/[id]?schedule", { id: practice.id })}>Change schedule</a>
      </p>
    {/if}
  {/if}

  {#if adoptedHabit}
    {#if data.routines.length === 0}
      <p class="hint">
        Group it with other Habits: <a href={resolve("/(app)/routines")}>create a Routine</a>.
      </p>
    {:else}
      <form method="POST" action="?/routine" class="routine">
        <label for="routine">Routine</label>
        <div class="actions">
          <select id="routine" name="routine">
            <option value="" selected={practice.routineId === null}>No Routine</option>
            {#each data.routines as routine (routine.id)}
              <option value={routine.id} selected={practice.routineId === routine.id}>
                {routine.name}
              </option>
            {/each}
          </select>
          <button class="secondary" type="submit">Save Routine</button>
        </div>
      </form>
    {/if}
  {/if}

  {#if practice.state === "established"}
    <form method="POST" action="?/stop" class="actions">
      <button class="secondary" type="submit">Stop this Habit</button>
    </form>
  {/if}

  {#if practice.state === "inactive"}
    <form method="POST" action="?/requeue" class="actions">
      <button class="secondary" type="submit">Put back in the Adoption Queue</button>
    </form>
  {/if}

  {#if adoptedAction}
    <form method="POST" action="?/actionDone" class="actions">
      <input type="hidden" name="done" value={practice.state === "open" ? "1" : "0"} />
      <button type="submit">{practice.state === "open" ? "Mark done" : "Reopen"}</button>
    </form>
  {/if}

  {#if data.confirmDelete}
    <section class="panel confirm" aria-labelledby="confirm-title">
      <h2 id="confirm-title">Delete this Practice?</h2>
      <p>Its Experiments and Completions are deleted too.</p>
      <form method="POST" action="?/delete" class="actions">
        <button class="danger" type="submit">Delete Practice</button>
        <a href={here}>Cancel</a>
      </form>
    </section>
  {:else}
    <p>
      <a class="danger-link" href={resolve("/(app)/practices/[id]?delete", { id: practice.id })}>
        Delete…
      </a>
    </p>
  {/if}
{/if}

<style>
  .title {
    overflow-wrap: anywhere;
  }
  dl {
    margin: 1.5rem 0;
  }
  dt {
    font-weight: 600;
    margin-top: 0.75rem;
  }
  dd {
    margin: 0.25rem 0 0;
    overflow-wrap: anywhere;
  }
  .routine select {
    width: auto;
    flex: 1 1 12rem;
    margin: 0;
  }
  .progress {
    font-weight: 600;
  }
  .due {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
  .why {
    white-space: pre-line;
  }
  .quote {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
  h2 {
    font-size: 1.1rem;
  }
  .confirm {
    margin-top: 1.5rem;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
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
  .high {
    border-left: 4px solid var(--danger);
  }
  .warning {
    border-left: 4px solid var(--warning);
    padding-left: 0.75rem;
  }
  .small {
    padding: 0.25rem 1rem;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
  }
  .danger-link {
    color: var(--danger);
  }
  .danger {
    background: var(--danger);
  }
</style>
