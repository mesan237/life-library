<script lang="ts">
  import PracticeFields from "#lib/components/PracticeFields.svelte";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();
  let back = $derived(
    data.discovery
      ? resolve("/(app)/discoveries/[id]", { id: data.discovery.id })
      : resolve("/(app)/practices")
  );
</script>

<svelte:head>
  <title>Add a Practice · Life Library</title>
</svelte:head>

<p><a href={back}>← {data.discovery ? "Discovery" : "Practices"}</a></p>

<form method="POST" action="?/create" class="panel">
  <h1>Add a Practice</h1>
  {#if data.discovery}
    <p class="hint from">From the Discovery: <span class="quote">{data.discovery.text}</span></p>
    <input type="hidden" name="discoveryId" value={data.discovery.id} />
  {/if}
  {#if data.suggestion}
    <p class="hint">Filled in from an AI suggestion. Change anything you like.</p>
  {/if}
  {#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
  <PracticeFields
    values={{
      kind: form?.kind ?? data.suggestion?.kind ?? "habit",
      title: form?.title ?? data.suggestion?.title ?? "",
      why: form?.why ?? data.suggestion?.why ?? "",
      weekdays: form?.weekdays ?? data.suggestion?.weekdays ?? [1, 2, 3, 4, 5, 6, 7],
    }}
  />
  <p class="hint">It goes to your Adoption Queue. Nothing starts until you adopt it.</p>
  <p class="actions"><button type="submit">Add to my queue</button> <a href={back}>Cancel</a></p>
</form>

<style>
  .from .quote {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
  }
</style>
