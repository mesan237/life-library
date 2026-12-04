<script lang="ts">
  import type { LayoutProps } from "./$types";

  let { children }: LayoutProps = $props();
</script>

<main>
  <p class="brand">Life Library</p>
  {@render children()}
</main>

<style>
  main {
    max-width: 28rem;
    margin: 0 auto;
    padding: 2rem 1rem 4rem;
  }
  .brand {
    font-weight: 700;
    color: var(--muted);
    margin: 0;
  }
</style>
