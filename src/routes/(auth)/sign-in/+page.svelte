<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { form }: PageProps = $props();
</script>

<svelte:head>
  <title>Sign in · Life Library</title>
</svelte:head>

<h1>Sign in</h1>

<form method="POST">
  {#if form?.message}
    <p class="error" role="alert">{form.message}</p>
  {/if}

  <label for="email">Email</label>
  <input
    id="email"
    name="email"
    type="email"
    autocomplete="email"
    required
    value={form?.email ?? ""}
  />

  <label for="password">Password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required />

  <p><button type="submit">Sign in</button></p>
</form>

<p>New here? <a href={resolve("/(auth)/sign-up")}>Create an account with your invitation</a></p>
