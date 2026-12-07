<script lang="ts">
  // "You've used 34% of this month's AI budget. It resets on 1 January." (UX spec §3.11)
  import LocalDate from "./LocalDate.svelte";

  let { share, resetsOn }: { share: number; resetsOn: Date } = $props();
  // Rounded down, so the notice never claims a threshold that was not reached.
  let percent = $derived(Math.floor(share * 100));
</script>

You've used {percent}% of this month's AI budget. It resets on
<LocalDate date={resetsOn} utc options={{ day: "numeric", month: "long" }} />.
