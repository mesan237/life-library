<script lang="ts">
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
</script>

<svelte:head>
  <title>Capture · Life Library</title>
</svelte:head>

<h1>Capture</h1>

<form method="POST">
  {#if form?.message}
    <p class="error" role="alert">{form.message}</p>
  {/if}

  <input type="hidden" name="idempotencyKey" value={form?.idempotencyKey ?? data.idempotencyKey} />

  <label for="text">What did you learn?</label>
  <textarea id="text" name="text" rows="6" maxlength="10000" required>{form?.text ?? ""}</textarea>

  <label for="note">Note <span class="optional">(optional)</span></label>
  <textarea id="note" name="note" rows="3" maxlength="10000" aria-describedby="note-hint"
    >{form?.note ?? ""}</textarea
  >
  <p id="note-hint" class="hint">Your own thoughts, kept beside the idea.</p>

  <p><button type="submit">Capture</button></p>
</form>

<style>
  .optional {
    font-weight: 400;
    color: var(--muted);
  }
</style>
