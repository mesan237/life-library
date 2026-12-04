<script lang="ts">
  import { onMount } from "svelte";

  // Shows a date in the reader's own locale and time zone (UX spec §6). The server
  // renders an unambiguous ISO date; the browser switches to its own format once mounted.
  let { date }: { date: Date } = $props();

  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });

  let text = $derived(
    mounted
      ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)
      : date.toISOString().slice(0, 10)
  );
</script>

<time datetime={date.toISOString()}>{text}</time>
