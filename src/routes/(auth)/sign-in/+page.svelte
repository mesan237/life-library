<script lang="ts">
  import LocalDate from "#lib/components/LocalDate.svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  const message = $derived(form?.message ?? data.googleError);
  const passwordChanged = page.url.searchParams.has("password-changed");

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

{#if passwordChanged}
  <p class="panel" role="status">Your password was changed. Sign in with your new password.</p>
{/if}

<form method="POST" action="?/signIn">
  {#if message}
    <p class="error" role="alert">{message}</p>
  {/if}

  <label for="email">Email</label>
  <input
    id="email"
    name="email"
    type="email"
    autocomplete="email"
    required
    defaultValue={form?.email ?? ""}
  />

  <label for="password">Password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required />

  <p><button type="submit">Sign in</button></p>
  <p><a href={resolve("/(auth)/forgot-password")}>Forgot your password?</a></p>
</form>

{#if data.googleEnabled}
  <form method="POST" action="?/google">
    <button type="submit" class="secondary">Continue with Google</button>
  </form>
{/if}

<p>New here? <a href={resolve("/(auth)/sign-up")}>Create an account with your invitation</a></p>
