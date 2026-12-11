<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { form }: PageProps = $props();
</script>

<svelte:head>
  <title>Reset your password · Life Library</title>
</svelte:head>

<h1>Reset your password</h1>

{#if form?.sent}
  <p class="panel" role="status">
    If an account uses this email, we've sent it a link to choose a new password. The link works for
    1 hour.
  </p>
{:else}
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
      defaultValue={form?.email ?? ""}
    />
    <p><button type="submit">Send reset link</button></p>
  </form>
{/if}

<p><a href={resolve("/(auth)/sign-in")}>Back to sign in</a></p>
