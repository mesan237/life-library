<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { form }: PageProps = $props();
</script>

<svelte:head>
  <title>Create your account · Life Library</title>
</svelte:head>

<h1>Create your account</h1>
<p>Life Library is in a private beta, open by invitation only.</p>

<form method="POST">
  {#if form?.message}
    <p class="error" role="alert">
      {form.message}
      {#if form.reason === "email_taken"}<a href={resolve("/(auth)/sign-in")}>Sign in</a>{/if}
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
    value={form?.invitationCode ?? ""}
  />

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
</form>

<p>Already have an account? <a href={resolve("/(auth)/sign-in")}>Sign in</a></p>

<style>
  h2 {
    font-size: 1.1rem;
    margin-top: 0;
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
