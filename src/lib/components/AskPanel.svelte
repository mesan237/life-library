<script lang="ts">
  // Ask your library (UX spec §8.2): a plain form post that works before the
  // JavaScript loads; while a question runs, the page refreshes every 3 s.
  import {
    answerParts,
    ASK_AI_OFF,
    ASK_CONFIRM_DELETE_ALL,
    ASK_DELETED_SOURCE,
    ASK_HINT,
    ASK_QUOTA,
    ASK_RUNNING,
  } from "#lib/ask-wording.ts";
  import LocalDate from "#lib/components/LocalDate.svelte";
  import RiskBadge from "#lib/components/RiskBadge.svelte";
  import VerdictBadge from "#lib/components/VerdictBadge.svelte";
  import { reasonMessage } from "#lib/processing-wording.ts";
  import { NOT_MEDICAL_ADVICE } from "#lib/risk-wording.ts";
  import type { VerdictKey } from "#lib/verdict-wording.ts";
  import { invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";

  type Source =
    | {
        id: string;
        text: string;
        claims: Array<{ riskLevel: "low" | "elevated" | "high"; verdict: string | null }>;
      }
    | { id: string; deleted: true };

  type Props = {
    ask: {
      blocked: "ai_off" | "quota_reached" | null;
      resetsOn: Date;
      questions: Array<{ id: string; question: string; status: string; createdAt: Date }>;
      current: {
        id: string;
        question: string;
        status: string;
        reason: string | null;
        answer: string | null;
        createdAt: Date;
      } | null;
      sources: Source[];
    };
    form: { askMessage?: string; question?: string } | null;
  };
  let { ask, form }: Props = $props();

  let current = $derived(ask.current);
  // Waiting or running, and not paused by the global cap: refresh until it ends.
  let running = $derived(
    current !== null &&
      (current.status === "running" || (current.status === "pending" && current.reason === null))
  );
  let cautious = $derived(
    ask.sources.some(
      (source) => !("deleted" in source) && source.claims.some((claim) => claim.riskLevel !== "low")
    )
  );
  let confirmDeleteAll = $derived(page.url.searchParams.has("deleteAll"));
  const here = resolve("/(app)/search");

  $effect(() => {
    if (!running) return;
    const timer = setInterval(() => void invalidate("app:ask"), 3000);
    return () => {
      clearInterval(timer);
    };
  });

  const sourceHref = (id: string) => resolve("/(app)/discoveries/[id]", { id });
</script>

<section class="ask" aria-labelledby="ask-title">
  <h2 id="ask-title">Ask your library</h2>
  {#if ask.blocked === "ai_off"}
    <p class="hint">
      {ASK_AI_OFF} <a href={resolve("/(app)/settings")}>Turn on in Settings</a>
    </p>
  {:else if ask.blocked === "quota_reached"}
    <p class="hint">
      {ASK_QUOTA}
      <LocalDate date={ask.resetsOn} utc options={{ day: "numeric", month: "long" }} />.
    </p>
  {:else}
    <form method="POST" action="?/ask">
      <label for="question" class="visually-hidden">Ask your library</label>
      <textarea
        id="question"
        name="question"
        rows="2"
        maxlength="500"
        required
        placeholder="What does my library say about sleep?"
        aria-describedby="ask-hint"
        defaultValue={form?.question ?? ""}></textarea>
      <p id="ask-hint" class="hint">{ASK_HINT}</p>
      {#if form?.askMessage}<p class="error" role="alert">{form.askMessage}</p>{/if}
      <p><button type="submit">Ask</button></p>
    </form>
  {/if}

  {#if current}
    <div class="panel ai answer" aria-live="polite">
      <p class="ai-label"><span class="ai-badge" aria-hidden="true">✦</span> AI</p>
      <p class="question"><strong>{current.question}</strong></p>
      {#if running}
        <p class="hint">{ASK_RUNNING}</p>
      {:else if current.status === "completed" && current.answer}
        <p class="text">
          {#each answerParts(current.answer) as part, index (index)}
            {#if "cite" in part}
              {@const source = ask.sources[part.cite - 1]}
              {#if source && !("deleted" in source)}
                <sup><a href={sourceHref(source.id)}>{part.cite}</a></sup>
              {:else}
                <sup>{part.cite}</sup>
              {/if}
            {:else}
              {part.text}
            {/if}
          {/each}
        </p>
        {#if ask.sources.length > 0}
          <p class="from">From your library:</p>
          <ol class="sources">
            {#each ask.sources as source (source.id)}
              <li>
                {#if "deleted" in source}
                  <span class="hint">{ASK_DELETED_SOURCE}</span>
                {:else}
                  <a href={sourceHref(source.id)} class="source-text">{source.text}</a>
                  <span class="badges">
                    {#each source.claims as claim, index (index)}
                      {#if claim.verdict}<VerdictBadge verdict={claim.verdict as VerdictKey} />{/if}
                      {#if claim.riskLevel !== "low"}<RiskBadge level={claim.riskLevel} />{/if}
                    {/each}
                  </span>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
        {#if cautious}<p class="hint">{NOT_MEDICAL_ADVICE}</p>{/if}
      {:else if current.status === "failed" || current.status === "skipped"}
        <p class="hint">{reasonMessage(current.reason)}</p>
        <form method="POST" action="?/retryQuestion">
          <input type="hidden" name="id" value={current.id} />
          <button class="secondary" type="submit">Try again</button>
        </form>
      {:else}
        <p class="hint">{reasonMessage(current.reason)}</p>
      {/if}
      <form method="POST" action="?/deleteQuestion" class="delete">
        <input type="hidden" name="id" value={current.id} />
        <button class="secondary" type="submit">Delete</button>
      </form>
    </div>
  {/if}

  {#if ask.questions.length > 1 || (ask.questions.length === 1 && ask.questions[0]?.id !== current?.id)}
    <details class="earlier">
      <summary>Earlier questions</summary>
      <ul>
        {#each ask.questions as question (question.id)}
          {#if question.id !== current?.id}
            <li>
              <a href={resolve(`/(app)/search?question=${question.id}`)}>{question.question}</a>
              <span class="hint"><LocalDate date={question.createdAt} /></span>
            </li>
          {/if}
        {/each}
      </ul>
    </details>
  {/if}
  {#if ask.questions.length > 0}
    {#if confirmDeleteAll}
      <div class="confirm" role="group" aria-labelledby="confirm-delete-all">
        <p id="confirm-delete-all">{ASK_CONFIRM_DELETE_ALL}</p>
        <form method="POST" action="?/deleteAllQuestions" class="row-actions">
          <button class="danger" type="submit">Delete all questions</button>
          <a href={here}>Cancel</a>
        </form>
      </div>
    {:else}
      <p>
        <a class="danger-link" href={resolve("/(app)/search?deleteAll")}>Delete all questions…</a>
      </p>
    {/if}
  {/if}
</section>

<style>
  .ask {
    margin-bottom: 2rem;
  }
  h2 {
    font-size: 1.1rem;
  }
  textarea {
    width: 100%;
  }
  /* The AI panel, as for the Summary (UX spec §4). */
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
  .question {
    margin: 0 0 0.5rem;
    overflow-wrap: anywhere;
  }
  .text {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .from {
    font-weight: 600;
    margin-bottom: 0.25rem;
  }
  .sources {
    padding-left: 1.25rem;
    margin: 0;
  }
  .sources li + li {
    margin-top: 0.5rem;
  }
  .source-text {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.25rem;
  }
  .delete {
    margin-top: 0.75rem;
  }
  .earlier summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    align-items: center;
  }
  .earlier ul {
    padding-left: 1.25rem;
  }
  .earlier li {
    margin: 0.5rem 0;
    overflow-wrap: anywhere;
  }
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    align-items: center;
  }
  .danger {
    background: var(--danger);
  }
  .danger-link {
    color: var(--danger);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
