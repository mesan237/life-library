<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PageProps } from "./$types";

  let { form }: PageProps = $props();

  // After "Delete my account" (UX spec §3.11): the date the account will be deleted.
  const deletionParam = page.url.searchParams.get("deletion");
  const deletionDate =
    deletionParam && !Number.isNaN(Date.parse(deletionParam)) ? new Date(deletionParam) : null;
</script>

<svelte:head>
  <title>Sign in · Life Library</title>
</svelte:head>

<h1>Sign in</h1>

{#if deletionDate}
  <p class="panel" role="status">
    Your account will be deleted on
    <strong><LocalDate date={deletionDate} utc options={{ dateStyle: "long" }} /></strong>. Sign in
    before then to cancel.
  </p>
{/if}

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
