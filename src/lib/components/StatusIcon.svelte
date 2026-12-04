<script lang="ts">
  // Icons for processing statuses (UX spec §4). Decorative: the status is always written next to them.
  let { status }: { status: "pending" | "running" | "completed" | "failed" | "skipped" } = $props();
</script>

<svg
  class="icon"
  class:spin={status === "running"}
  viewBox="0 0 16 16"
  width="16"
  height="16"
  aria-hidden="true"
  fill="none"
  stroke="currentColor"
  stroke-width="1.6"
  stroke-linecap="round"
>
  {#if status === "pending"}
    <circle cx="8" cy="8" r="6.2" /><path d="M8 4.5V8l2.3 1.6" />
  {:else if status === "running"}
    <path d="M8 1.8a6.2 6.2 0 1 1-6.2 6.2" />
  {:else if status === "completed"}
    <path d="M3 8.5l3.2 3L13 4.5" />
  {:else if status === "failed"}
    <path d="M8 2 1.5 13.5h13Z" stroke-linejoin="round" /><path d="M8 6.5v3.2M8 11.6v.1" />
  {:else}
    <path d="M3.5 8h9" />
  {/if}
</svg>

<style>
  .icon {
    flex: none;
    vertical-align: -0.15em;
  }
  .spin {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
</style>
