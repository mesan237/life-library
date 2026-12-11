<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
</script>

<svelte:head>
  <title>Choose a new password · Life Library</title>
  <!-- The address holds the reset token: never send it to other sites. ("no-referrer"
       would also blank the Origin of this page's own form post, which SvelteKit refuses.) -->
  <meta name="referrer" content="same-origin" />
</svelte:head>

<h1>Choose a new password</h1>

{#if !data.token || form?.reason === "invalid_token"}
  <p class="error" role="alert">This link has expired or has already been used.</p>
  <p><a href={resolve("/(auth)/forgot-password")}>Ask for a new link</a></p>
{:else}
  <form method="POST">
    {#if form?.message}
      <p class="error" role="alert">{form.message}</p>
    {/if}
    <input type="hidden" name="token" value={data.token} />
    <label for="newPassword">New password</label>
    <input
      id="newPassword"
      name="newPassword"
      type="password"
      autocomplete="new-password"
      minlength="10"
      required
      aria-describedby="password-hint"
    />
    <p id="password-hint" class="hint">At least 10 characters.</p>
    <p><button type="submit">Save new password</button></p>
  </form>
{/if}
