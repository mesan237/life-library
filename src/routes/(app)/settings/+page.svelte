<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
</script>

<svelte:head>
  <title>Settings · Life Library</title>
</svelte:head>

<h1>Settings</h1>

<section class="panel">
  <p>Signed in as <strong>{data.email}</strong></p>
  <form method="POST" action="?/signOut">
    <button type="submit">Sign out</button>
  </form>
</section>

<p><a href={resolve("/services")}>Services we use</a></p>
