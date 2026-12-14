<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import StatusIcon from "#lib/components/StatusIcon.svelte";
  import VerdictBadge from "#lib/components/VerdictBadge.svelte";
  import { VERDICT_MEANINGS } from "#lib/verdict-wording.ts";
  import { NO_CLAIMS_MESSAGE } from "#lib/risk-wording.ts";
  import {
    NO_SUGGESTIONS,
    PRACTICE_KIND_LABELS,
    PRACTICE_STATE_LABELS,
    scheduleText,
    SUGGESTIONS_AI_OFF,
    SUGGESTIONS_QUOTA,
  } from "#lib/practice-wording.ts";
  import { reasonMessage, STATUS_LABELS, STEP_LABELS } from "#lib/processing-wording.ts";
  import { invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let discovery = $derived(data.discovery);
  let here = $derived(resolve("/(app)/discoveries/[id]", { id: discovery.id }));
  let processing = $derived(data.processing);
  let stepsByKind = $derived(
    Object.fromEntries((processing?.steps ?? []).map((step) => [step.kind, step]))
  );
  let summaryStep = $derived(stepsByKind["summary"]);
  let claimsStep = $derived(stepsByKind["claims"]);
  // Something will change soon: a step is running, or waiting for a job (not paused by the global cap).
  let suggestions = $derived(data.suggestions);
  let suggesting = $derived(
    suggestions?.status === "running" ||
      (suggestions?.status === "pending" && suggestions.reason === null)
  );
  let active = $derived(
    suggesting ||
      (processing?.steps.some(
        (step) =>
          step.status === "running" ||
          (step.status === "pending" && step.reason !== "global_cap_reached")
      ) ??
        false)
  );

  // While something is waiting or running, refresh the status every 5 s without a full reload.
  $effect(() => {
    if (!active) return;
    const timer = setInterval(() => void invalidate("app:processing"), 5000);
    return () => {
      clearInterval(timer);
    };
  });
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
    <h1 class="label">
      AI{#if discovery.source}, from <a
          href={resolve("/(app)/sources/[id]", { id: discovery.source.id })}
        >
          {discovery.source.name}
        </a>{/if}
    </h1>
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

<section aria-labelledby="summary-title">
  <h2 id="summary-title">Summary</h2>
  {#if discovery.summary}
    <div class="panel ai">
      <p class="ai-label"><span class="ai-badge" aria-hidden="true">✦</span> AI</p>
      <p class="text">{discovery.summary}</p>
    </div>
  {:else if summaryStep}
    {@render stepStatus(summaryStep)}
  {/if}
</section>

<section aria-labelledby="claims-title">
  <h2 id="claims-title">Claims</h2>
  {#if discovery.claims.length > 0}
    <ul class="claims">
      {#each discovery.claims as claim (claim.id)}
        {@const evaluation = data.evaluations[claim.id]}
        {@const verdict = data.verdicts[claim.id]?.verdict}
        <li>
          <a href={resolve("/(app)/claims/[id]", { id: claim.id })}>{claim.text}</a>
          {#if claim.riskLevel !== "low"}<RiskBadge level={claim.riskLevel} />{/if}
          {#if verdict}
            <span class="claim-verdict">
              <VerdictBadge {verdict} />
              <span class="hint">{VERDICT_MEANINGS[verdict]}</span>
            </span>
          {:else if evaluation}
            <span class="status-line hint">
              <StatusIcon status={evaluation.status} />
              Evaluation: {STATUS_LABELS[evaluation.status]}
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if claimsStep?.status === "completed"}
    <p class="hint">{NO_CLAIMS_MESSAGE}</p>
  {:else if claimsStep}
    {@render stepStatus(claimsStep)}
  {/if}
</section>

{#if data.related.length > 0}
  <section aria-labelledby="related-title">
    <h2 id="related-title">Related Discoveries</h2>
    <ul class="related">
      {#each data.related as related (related.id)}
        <li>
          <a href={resolve("/(app)/discoveries/[id]", { id: related.id })}>
            <span class="related-text">
              {related.segments.map((segment) => segment.text).join("")}
            </span>
            <span class="hint related-meta">
              <span>{related.categoryName}</span>
              {#if related.sourceName}
                <span aria-hidden="true">·</span>
                <span>{related.sourceName}</span>
              {/if}
              <span aria-hidden="true">·</span>
              <LocalDate date={related.createdAt} />
            </span>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<section aria-labelledby="practices-title">
  <h2 id="practices-title">Practices</h2>
  {#if data.practices.length > 0}
    <ul class="practices">
      {#each data.practices as practice (practice.id)}
        <li>
          <a href={resolve("/(app)/practices/[id]", { id: practice.id })}>{practice.title}</a>
          <span class="hint">{PRACTICE_STATE_LABELS[practice.state]}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">Turn what you learned into something you do.</p>
  {/if}

  <div class="suggestions">
    {#if suggesting}
      <p class="hint" aria-live="polite">Suggesting…</p>
    {:else if suggestions?.status === "completed" && suggestions.suggestions.length === 0}
      <p class="hint">{NO_SUGGESTIONS}</p>
    {:else if suggestions?.status === "completed"}
      <div class="panel ai">
        <p class="ai-label"><span class="ai-badge" aria-hidden="true">✦</span> AI suggestions</p>
        <ul class="suggestion-list">
          {#each suggestions.suggestions as suggestion, index (index)}
            <li>
              <p class="suggestion-title">{suggestion.title}</p>
              <p class="hint">
                {PRACTICE_KIND_LABELS[suggestion.kind]}{suggestion.weekdays
                  ? ` · ${scheduleText(suggestion.weekdays)}`
                  : ""}
              </p>
              <p>{suggestion.why}</p>
              <a
                href={resolve(
                  `/(app)/practices/new?discovery=${discovery.id}&suggestion=${String(index)}`
                )}
              >
                Add to my queue
              </a>
            </li>
          {/each}
        </ul>
      </div>
    {:else if suggestions}
      <p class="hint">{reasonMessage(suggestions.reason)}</p>
    {/if}

    {#if data.suggestBlocked === "ai_off"}
      <p class="hint">
        {SUGGESTIONS_AI_OFF} <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
      </p>
    {:else if data.suggestBlocked === "quota_reached"}
      <p class="hint">
        {SUGGESTIONS_QUOTA}
        <LocalDate date={data.quotaResetsOn} utc options={{ day: "numeric", month: "long" }} />.
      </p>
    {:else if !suggesting}
      <form method="POST" action="?/suggest">
        <button class="secondary" type="submit">
          {suggestions ? "Suggest again" : "Suggest Practices"}
        </button>
      </form>
    {/if}
  </div>

  <p class="practice-actions">
    <a href={resolve(`/(app)/practices/new?discovery=${discovery.id}`)}>Make this a Practice</a>
    <a href={resolve("/(app)/practices")}>All Practices</a>
  </p>
</section>

{#snippet stepStatus(step: NonNullable<typeof summaryStep>)}
  <div class="step-status">
    <p class="status-line">
      <StatusIcon status={step.status} />
      <span>{STATUS_LABELS[step.status]}</span>
    </p>
    {#if step.status === "pending" && step.reason}
      <p class="hint">{reasonMessage(step.reason)}</p>
    {/if}
    {#if step.status === "failed" || step.status === "skipped"}
      <p class="hint">
        {reasonMessage(step.reason)}
        {#if step.reason === "quota_reached"}
          It resets on <LocalDate
            date={data.quotaResetsOn}
            utc
            options={{ day: "numeric", month: "long" }}
          />.
        {/if}
      </p>
      <form method="POST" action="?/retry" class="step-actions">
        <input type="hidden" name="step" value={step.kind} />
        {#if step.reason === "ai_off"}
          <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
        {/if}
        <button class="small" type="submit">Retry</button>
      </form>
    {/if}
  </div>
{/snippet}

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

<section aria-labelledby="organise-title">
  <h2 id="organise-title">Category and Tags</h2>

  <form method="POST" action="?/setCategory" class="category">
    {#if form?.categoryMessage}<p class="error" role="alert">{form.categoryMessage}</p>{/if}
    <label for="category">Category</label>
    <div class="row">
      <select id="category" name="categoryId">
        {#each data.categories as category (category.id)}
          <option value={category.id} selected={category.id === discovery.category.id}>
            {category.name}
          </option>
        {/each}
      </select>
      <button type="submit">Save</button>
    </div>
    <p class="hint"><a href={resolve("/(app)/categories")}>Manage Categories</a></p>
  </form>

  <h3 class="tags-title">Tags</h3>
  {#if discovery.tags.length === 0}
    <p class="hint">No Tags yet.</p>
  {:else}
    <ul class="chips">
      {#each discovery.tags as tag (tag)}
        <li>
          <form method="POST" action="?/removeTag">
            <input type="hidden" name="tag" value={tag} />
            <span>{tag}</span>
            <button class="chip-remove" type="submit" aria-label="Remove Tag {tag}">×</button>
          </form>
        </li>
      {/each}
    </ul>
  {/if}
  <form method="POST" action="?/addTags">
    {#if form?.tagMessage}<p class="error" role="alert">{form.tagMessage}</p>{/if}
    <label for="new-tags">Add Tags</label>
    <div class="row">
      <input
        type="text"
        id="new-tags"
        name="tags"
        defaultValue={form?.tagInput ?? ""}
        aria-describedby="tags-hint"
        required
      />
      <button type="submit">Add</button>
    </div>
    <p class="hint" id="tags-hint">Separate several Tags with commas.</p>
  </form>
</section>

{#if discovery.source}
  <section aria-labelledby="source-title">
    <h2 id="source-title">Source</h2>
    <p class="source-link">
      <a href={resolve("/(app)/sources/[id]", { id: discovery.source.id })}>
        {discovery.source.name}
      </a>
    </p>
  </section>
{/if}

{#if processing}
  <section aria-labelledby="processing-title">
    <details open={processing.status !== "completed"}>
      <summary>
        <h2 id="processing-title">Processing</h2>
        <span class="status-line" aria-live="polite">
          <StatusIcon status={processing.status} />
          {STATUS_LABELS[processing.status]}
        </span>
      </summary>
      <ul class="steps">
        {#each processing.steps as step (step.kind)}
          <li>
            <strong>{STEP_LABELS[step.kind]}</strong>
            {@render stepStatus(step)}
          </li>
        {/each}
      </ul>
    </details>
  </section>
{/if}

<style>
  .claims {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .claims li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }
  .claim-verdict {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.5rem;
    flex-basis: 100%;
  }
  .claims a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    overflow-wrap: anywhere;
  }
  .small {
    padding: 0.25rem 1rem;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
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
  .status-line {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-weight: 600;
  }
  .step-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    margin-top: 0.5rem;
  }
  details summary {
    display: flex;
    align-items: baseline;
    gap: 1rem;
    cursor: pointer;
    min-height: 44px;
  }
  details summary h2 {
    margin: 2rem 0 0;
  }
  .steps {
    list-style: none;
    padding: 0;
  }
  .steps li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }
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
  .practices {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .practices li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: baseline;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
    overflow-wrap: anywhere;
  }
  .practice-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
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
  .row {
    display: flex;
    gap: 0.5rem;
  }
  .row input,
  .row select {
    flex: 1;
    min-width: 0;
    margin: 0;
  }
  .row + .hint {
    margin-top: 0.5rem;
  }
  .category .row {
    margin-top: 0.25rem;
  }
  .tags-title {
    font-size: 1rem;
    margin: 1.5rem 0 0.5rem;
  }
  .chips {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0;
    margin: 0;
  }
  .chips form {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding-left: 0.75rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .chips span {
    overflow-wrap: anywhere;
  }
  .chip-remove {
    min-width: 44px;
    padding: 0;
    background: none;
    color: var(--text);
    font-size: 1.25rem;
    font-weight: 400;
  }
  .source-link {
    overflow-wrap: anywhere;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
  .suggestion-list {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .suggestion-list li + li {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }
  .suggestion-title {
    font-weight: 600;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .suggestion-list a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .related {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .related li + li {
    border-top: 1px solid var(--border);
  }
  .related a {
    display: block;
    padding: 0.75rem 0;
    color: var(--text);
    text-decoration: none;
  }
  .related-text {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .related-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
</style>
