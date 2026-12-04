<script lang="ts">
  import RiskBadge from "#lib/components/RiskBadge.svelte";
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
  <p class="hint">Checking this Claim against research arrives in a later update.</p>
</section>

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
