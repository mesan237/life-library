<script lang="ts">
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import {
    PRACTICE_KIND_LABELS,
    PRACTICE_STATE_LABELS,
    scheduleText,
  } from "#lib/practice-wording.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let sections = $derived([
    {
      id: "queue",
      title: "Adoption Queue",
      empty: "Nothing waiting. Turn a Discovery into a Practice, or add one.",
      practices: data.sections.queue,
    },
    {
      id: "experimenting",
      title: "In an Experiment",
      empty: "No Habits in an Experiment.",
      practices: data.sections.experimenting,
    },
    {
      id: "established",
      title: "Established",
      empty: "No Established Habits yet.",
      practices: data.sections.established,
    },
    {
      id: "actions",
      title: "Actions",
      empty: "No adopted Actions.",
      practices: data.sections.actions,
    },
    {
      id: "inactive",
      title: "Inactive",
      empty: "No inactive Habits.",
      practices: data.sections.inactive,
    },
  ]);
</script>

<svelte:head>
  <title>Practices · Life Library</title>
</svelte:head>

<h1>Practices</h1>
{#if data.deleted}<p class="toast" role="status">Practice deleted.</p>{/if}
<p class="actions">
  <a class="button" href={resolve("/(app)/practices/new")}>Add a Practice</a>
  <a href={resolve("/(app)/routines")}>Routines</a>
</p>

{#each sections as section (section.id)}
  <section aria-labelledby="{section.id}-title">
    <h2 id="{section.id}-title">
      {section.title}{#if section.practices.length > 0}
        <span class="count"> ({section.practices.length})</span>{/if}
    </h2>
    {#if section.practices.length === 0}
      <p class="hint">{section.empty}</p>
    {:else}
      <ul class="list">
        {#each section.practices as practice (practice.id)}
          <li>
            <a href={resolve("/(app)/practices/[id]", { id: practice.id })}>
              <span class="title">{practice.title}</span>
              {#if data.risks[practice.id] === "elevated" || data.risks[practice.id] === "high"}
                <RiskBadge level={data.risks[practice.id] ?? "low"} />
              {/if}
              <span class="hint meta">
                <span>{PRACTICE_KIND_LABELS[practice.kind]}</span>
                {#if practice.weekdays}
                  <span aria-hidden="true">·</span><span>{scheduleText(practice.weekdays)}</span>
                {/if}
                {#if section.id === "actions"}
                  <span aria-hidden="true">·</span><span>
                    {PRACTICE_STATE_LABELS[practice.state]}
                  </span>
                {/if}
              </span>
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/each}

<style>
  h2 {
    font-size: 1.1rem;
    margin-top: 2rem;
  }
  .count {
    font-weight: 400;
    color: var(--muted);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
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
  .list {
    list-style: none;
    padding: 0;
    margin: 0;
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
  .title {
    display: block;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
</style>
