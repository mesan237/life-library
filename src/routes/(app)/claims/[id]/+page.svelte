<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import StatusIcon from "#lib/components/StatusIcon.svelte";
  import VerdictBadge from "#lib/components/VerdictBadge.svelte";
  import { reasonMessage, STATUS_LABELS } from "#lib/processing-wording.ts";
  import { authorList, VERDICT_MEANINGS } from "#lib/verdict-wording.ts";
  import { invalidate } from "$app/navigation";
  import {
    ELEVATED_MESSAGE,
    HIGH_MESSAGE,
    HIGH_TITLE,
    NOT_MEDICAL_ADVICE,
  } from "#lib/risk-wording.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let claim = $derived(data.claim);
  let evaluation = $derived(data.evaluation);
  let active = $derived(
    evaluation?.status === "running" ||
      (evaluation?.status === "pending" && evaluation.reason !== "global_cap_reached")
  );
  let supporting = $derived(evaluation?.evidence.filter((e) => e.stance === "supports") ?? []);
  let contradicting = $derived(
    evaluation?.evidence.filter((e) => e.stance === "contradicts") ?? []
  );

  // While the Evaluation is waiting or running, refresh every 5 s without a full reload.
  $effect(() => {
    if (!active) return;
    const timer = setInterval(() => void invalidate("app:processing"), 5000);
    return () => {
      clearInterval(timer);
    };
  });
</script>

<svelte:head>
  <title>Claim · Life Library</title>
</svelte:head>

<p>
  <a href={resolve("/(app)/discoveries/[id]", { id: claim.discoveryId })}>← Discovery</a>
</p>

{#if claim.riskLevel === "high"}
  <section class="high-risk" aria-label="Health warning">
    <p><strong>{HIGH_TITLE}</strong> {HIGH_MESSAGE}</p>
  </section>
{/if}

<p class="label">Claim</p>
<div class="panel ai">
  <p class="ai-label"><span class="ai-badge" aria-hidden="true">✦</span> AI, from your Discovery</p>
  <h1 class="text">{claim.text}</h1>
</div>

<section aria-labelledby="risk-title">
  <h2 id="risk-title">Risk</h2>
  <p><RiskBadge level={claim.riskLevel} /></p>
  {#if claim.riskLevel === "elevated"}
    <p>{ELEVATED_MESSAGE}</p>
  {/if}
</section>

<section aria-labelledby="evaluation-title">
  <h2 id="evaluation-title">Evaluation</h2>
  {#if !evaluation}
    <p class="hint">This Claim has not been evaluated.</p>
  {:else if evaluation.status === "completed" && evaluation.verdict}
    <p class="verdict"><VerdictBadge verdict={evaluation.verdict} /></p>
    <p class="meaning">{VERDICT_MEANINGS[evaluation.verdict]}</p>
    {#if evaluation.explanation}
      <div class="panel ai">
        <p class="ai-label"><span class="ai-badge" aria-hidden="true">✦</span> AI</p>
        <p class="explanation">{evaluation.explanation}</p>
      </div>
    {/if}
    {#if evaluation.evidence.length === 0}
      <p class="hint">
        Searched automatically on <LocalDate date={evaluation.completedAt ?? new Date()} />.
      </p>
    {:else}
      <p class="hint">
        Based on {evaluation.evidence.length}
        {evaluation.evidence.length === 1 ? "study" : "studies"} found automatically on
        <LocalDate date={evaluation.retrievedAt ?? evaluation.completedAt ?? new Date()} />. Open
        them to check for yourself.
      </p>
    {/if}
    {#if evaluation.verdict === "mixed"}
      <h3>Supports the claim</h3>
      {@render evidenceList(supporting)}
      <h3>Contradicts the claim</h3>
      {@render evidenceList(contradicting)}
    {:else if evaluation.evidence.length > 0}
      <h3>Evidence</h3>
      {@render evidenceList(evaluation.evidence)}
    {/if}
  {:else}
    <p class="status-line">
      <StatusIcon status={evaluation.status} />
      <span>{STATUS_LABELS[evaluation.status]}</span>
    </p>
    {#if evaluation.reason}<p class="hint">{reasonMessage(evaluation.reason)}</p>{/if}
    {#if evaluation.status === "failed" || evaluation.status === "skipped"}
      <form method="POST" action="?/retry" class="retry">
        {#if evaluation.reason === "ai_off"}
          <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
        {/if}
        <button class="small" type="submit">Retry</button>
      </form>
    {/if}
  {/if}
</section>

{#snippet evidenceList(items: NonNullable<typeof evaluation>["evidence"])}
  <ul class="evidence">
    {#each items as item (item.id)}
      <li>
        <a href={item.url} target="_blank" rel="noopener noreferrer external">{item.title}</a>
        <p class="hint">
          {[authorList(item.authors), item.year, item.venue].filter(Boolean).join(" · ")}
        </p>
        <p class="excerpt">{item.excerpt}</p>
      </li>
    {/each}
  </ul>
{/snippet}

<section aria-labelledby="source-discovery-title">
  <h2 id="source-discovery-title">From the Discovery</h2>
  <p class="hint">{claim.discoveryText.author === "user" ? "You wrote" : "AI"}</p>
  <p class="quote">{claim.discoveryText.text}</p>
</section>

<footer class="notice">
  <p>{NOT_MEDICAL_ADVICE}</p>
</footer>

<style>
  .label {
    font-size: 0.9rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin-bottom: 0.25rem;
  }
  .text {
    font-size: 1.2rem;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .ai {
    border-left: 4px solid var(--accent);
  }
  .ai-label {
    margin: 0 0 0.25rem;
    font-size: 0.85rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .ai-badge {
    color: var(--accent);
  }
  h2 {
    font-size: 1.1rem;
    margin-top: 2rem;
  }
  .high-risk {
    border: 2px solid var(--danger);
    border-radius: 12px;
    padding: 1rem;
    margin: 1rem 0;
  }
  .high-risk p {
    margin: 0;
  }
  .high-risk strong {
    color: var(--danger);
  }
  .verdict {
    margin: 0;
    font-size: 1.1rem;
  }
  .meaning {
    margin: 0.25rem 0 0;
  }
  .explanation {
    margin: 0;
    white-space: pre-wrap;
  }
  h3 {
    font-size: 1rem;
    margin: 1.5rem 0 0.5rem;
  }
  .evidence {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .evidence li {
    padding: 0.75rem 0;
    border-bottom: 1px solid var(--border);
  }
  .evidence a {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .excerpt {
    margin: 0.25rem 0 0;
    font-size: 0.95rem;
  }
  .status-line {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-weight: 600;
  }
  .retry {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    margin-top: 0.5rem;
  }
  .small {
    padding: 0.25rem 1rem;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
  }
  .quote {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border-left: 3px solid var(--border);
    padding-left: 0.75rem;
  }
  .notice {
    margin-top: 2.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 0.9rem;
  }
</style>
