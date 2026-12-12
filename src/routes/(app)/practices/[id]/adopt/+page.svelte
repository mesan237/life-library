<script lang="ts">
  import CalendarDate from "#lib/components/CalendarDate.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import {
    HIGH_RISK_BLOCK_MESSAGE,
    limitMessage,
    NOT_SUPPORTED_MESSAGE,
  } from "#lib/practice-wording.ts";
  import { ELEVATED_MESSAGE } from "#lib/risk-wording.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let practice = $derived(data.practice);
  let back = $derived(resolve("/(app)/practices/[id]", { id: practice.id }));
  let habit = $derived(practice.kind === "habit");
  let blocked = $derived(data.risk.adoptionLevel === "high" || data.limitReached);
</script>

<svelte:head>
  <title>Adopt {practice.title} · Life Library</title>
</svelte:head>

<p><a href={back}>← {practice.title}</a></p>

<form method="POST" action="?/adopt" class="panel">
  <h1>Adopt this {habit ? "Habit" : "Action"}?</h1>
  <p class="title">{practice.title}</p>
  {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

  {#if data.risk.adoptionLevel === "high"}
    <div class="warning high" role="note">
      <RiskBadge level="high" />
      <p>{HIGH_RISK_BLOCK_MESSAGE}</p>
    </div>
  {:else}
    {#if data.limitReached}
      <div class="warning" role="note">
        <p>{limitMessage(data.running.length)}</p>
        <ul>
          {#each data.running as experiment (experiment.practiceId)}
            <li>
              <a href={resolve("/(app)/practices/[id]", { id: experiment.practiceId })}>
                {experiment.title}
              </a>
              <span class="hint">until <CalendarDate date={experiment.endDate} /></span>
            </li>
          {/each}
        </ul>
        <p><a href={resolve("/(app)/settings")}>Settings</a></p>
      </div>
    {/if}

    {#if data.risk.adoptionLevel === "elevated" && !data.limitReached}
      <div class="warning" role="note">
        <RiskBadge level="elevated" />
        <p>{ELEVATED_MESSAGE}</p>
        {#if !data.risk.checked}
          <p class="hint">Its risk hasn't been checked, so it's treated as Elevated.</p>
        {/if}
        <label class="ack">
          <input type="checkbox" name="acknowledgedElevated" required /> I understand
        </label>
      </div>
    {/if}

    {#if data.risk.notSupported && !data.limitReached}
      <div class="warning" role="note">
        <p>{NOT_SUPPORTED_MESSAGE}</p>
        <label class="ack">
          <input type="checkbox" name="acknowledgedNotSupported" required /> I understand
        </label>
      </div>
    {/if}

    {#if habit && !data.limitReached}
      <label for="experiment-days">Experiment length (days)</label>
      <input
        type="number"
        id="experiment-days"
        name="experimentDays"
        min={data.days.min}
        max={data.days.max}
        step="1"
        required
        defaultValue={form?.experimentDays ?? String(data.days.default)}
        aria-describedby="days-hint"
      />
      <p id="days-hint" class="hint">
        7 to 60 days. It starts today, <CalendarDate date={data.today} />; with 21 days it ends on
        <CalendarDate date={data.defaultEnd} />. Then you decide whether to keep it.
      </p>
    {/if}
  {/if}

  <p class="actions">
    {#if !blocked}
      <button type="submit">Adopt this {habit ? "Habit" : "Action"}</button>
    {/if}
    <a href={back}>{blocked ? "Back" : "Cancel"}</a>
  </p>
</form>

<style>
  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .warning {
    border-left: 4px solid var(--warning);
    padding: 0.25rem 0 0.25rem 0.75rem;
    margin: 1rem 0;
  }
  .warning.high {
    border-left-color: var(--danger);
  }
  .ack {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  .ack input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
</style>
