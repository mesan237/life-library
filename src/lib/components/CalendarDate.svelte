<script lang="ts">
  // A local calendar date ("YYYY-MM-DD", already in the user's time zone), shown in
  // the reader's format without shifting it to another day.
  import LocalDate from "./LocalDate.svelte";

  let {
    date,
    options = { weekday: "short", day: "numeric", month: "long" },
  }: { date: string; options?: Intl.DateTimeFormatOptions } = $props();
</script>

<LocalDate date={new Date(`${date}T00:00:00Z`)} utc {options} />
