<script lang="ts">
  // A Verdict as a word and an icon, never a score or colour alone (UX spec §5.1, P22).
  import { VERDICT_LABELS, type VerdictKey } from "#lib/verdict-wording.ts";

  let { verdict }: { verdict: VerdictKey } = $props();
</script>

<span class="verdict">
  <svg
    viewBox="0 0 16 16"
    width="14"
    height="14"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#if verdict === "well_supported"}
      <path d="M2 8.5l3 3 4-5M7.5 11.5l1 0L14 4.5" />
    {:else if verdict === "some_support"}
      <path d="M3 8.5l3.2 3L13 4.5" />
    {:else if verdict === "mixed"}
      <path d="M3 5h8l-2-2M13 11H5l2 2" />
    {:else if verdict === "not_supported"}
      <path d="M4 4l8 8M12 4l-8 8" />
    {:else}
      <circle cx="8" cy="8" r="6.2" /><path
        d="M6.3 6.3a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1v.5M8 11.6v.1"
      />
    {/if}
  </svg>
  {VERDICT_LABELS[verdict]}
</span>

<style>
  .verdict {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-weight: 600;
    white-space: nowrap;
  }
</style>
