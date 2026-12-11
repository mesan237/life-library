<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Account scheduled for deletion · Life Library</title>
</svelte:head>

<main>
  <h1>Your account is scheduled for deletion</h1>
  <p>
    Your account will be deleted on
    <strong><LocalDate date={data.scheduledFor} utc options={{ dateStyle: "long" }} /></strong>,
    with everything in it. Until then you can change your mind.
  </p>

  <form method="POST" action="?/cancel">
    <button type="submit">Cancel deletion</button>
  </form>

  <p>
    <a href={resolve("/(app)/settings/export")} download data-sveltekit-reload>Export my data</a>
    before it's deleted.
  </p>

  <form method="POST" action="?/signOut">
    <button type="submit" class="secondary">Sign out</button>
  </form>
</main>

<style>
  main {
    max-width: 36rem;
    margin: 0 auto;
    padding: 2rem 1rem;
  }
  form {
    margin: 1.5rem 0;
  }
  .secondary {
    color: var(--text);
    background: var(--panel);
    border: 1px solid var(--border);
  }
</style>
