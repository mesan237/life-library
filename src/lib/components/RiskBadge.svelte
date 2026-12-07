<script lang="ts">
  // A Risk level as words and an icon, never colour alone (UX spec §1, §5.2).
  import { RISK_LABELS } from "#lib/risk-wording.ts";

  let { level }: { level: "low" | "elevated" | "high" } = $props();
</script>

<span class="badge {level}">
  <svg
    viewBox="0 0 16 16"
    width="14"
    height="14"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linejoin="round"
    stroke-linecap="round"
  >
    {#if level === "high"}
      <path d="M5.3 1.5h5.4l3.8 3.8v5.4l-3.8 3.8H5.3l-3.8-3.8V5.3Z" /><path d="M5 8h6" />
    {:else if level === "elevated"}
      <path d="M8 2 1.5 13.5h13Z" /><path d="M8 6.5v3.2M8 11.6v.1" />
    {:else}
      <circle cx="8" cy="8" r="6.2" /><path d="M8 7.5v3.5M8 5v.1" />
    {/if}
  </svg>
  {RISK_LABELS[level]}
</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.5rem;
    border: 1px solid currentColor;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .low {
    color: var(--muted);
  }
  .elevated {
    color: var(--warning);
  }
  .high {
    color: var(--danger);
  }
</style>
