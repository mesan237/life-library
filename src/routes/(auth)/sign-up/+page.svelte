<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  const message = $derived(form?.message ?? data.googleError);
</script>

<svelte:head>
  <title>Create your account · Life Library</title>
</svelte:head>

<h1>Create your account</h1>
<p>Life Library is in a private beta, open by invitation only.</p>

<form method="POST" action="?/create">
  {#if message}
    <p class="error" role="alert">
      {message}
      {#if form?.reason === "email_taken"}<a href={resolve("/(auth)/sign-in")}>Sign in</a>{/if}
    </p>
  {/if}

  <label for="invitationCode">Invitation code</label>
  <input
    id="invitationCode"
    name="invitationCode"
    type="text"
    autocomplete="off"
    autocapitalize="characters"
    spellcheck="false"
    required
    defaultValue={form?.invitationCode ?? ""}
  />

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
  <input
    id="password"
    name="password"
    type="password"
    autocomplete="new-password"
    minlength="10"
    required
    aria-describedby="password-hint"
  />
  <p id="password-hint" class="hint">At least 10 characters.</p>

  <section class="panel" aria-labelledby="disclosure-title">
    <h2 id="disclosure-title">How your content is processed</h2>
    <p>
      Life Library uses AI to process what you capture. Your Discoveries are sent to
      <strong>Anthropic</strong> (AI) and search queries based on your Claims are sent to
      <strong>OpenAlex, Europe PMC and PubMed</strong>. They don't train models on your data. You
      can turn AI off at any time in Settings; everything else keeps working.
    </p>
    <p><a href={resolve("/services")}>Full list of services we use</a></p>
    <label class="checkbox">
      <input name="acceptedDisclosure" type="checkbox" required />
      I understand
    </label>
  </section>

  <button type="submit">Create account</button>
  {#if data.googleEnabled}
    <p class="or">or, with the invitation code and confirmation above:</p>
    <button type="submit" class="secondary" formaction="?/google" formnovalidate>
      Continue with Google
    </button>
  {/if}
</form>

<p>Already have an account? <a href={resolve("/(auth)/sign-in")}>Sign in</a></p>

<style>
  h2 {
    font-size: 1.1rem;
    margin-top: 0;
  }
  .or {
    margin-bottom: 0.25rem;
  }
  .checkbox {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  .checkbox input {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
