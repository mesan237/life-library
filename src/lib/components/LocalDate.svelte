<script lang="ts">
  import { onMount } from "svelte";

  // Shows a date in the reader's own locale and time zone (UX spec §6). The server
  // renders an unambiguous ISO date; the browser switches to its own format once mounted.
  // `utc` keeps a date that is defined in UTC, such as the monthly reset, on its own day.
  let {
    date,
    utc = false,
    options = { dateStyle: "medium" },
  }: { date: Date; utc?: boolean; options?: Intl.DateTimeFormatOptions } = $props();

  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });

  let text = $derived(
    mounted
      ? new Intl.DateTimeFormat(undefined, {
          ...options,
          ...(utc ? { timeZone: "UTC" } : {}),
        }).format(date)
      : date.toISOString().slice(0, 10)
  );
</script>

<time datetime={date.toISOString()}>{text}</time>
