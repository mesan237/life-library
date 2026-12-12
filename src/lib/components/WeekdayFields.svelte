<script lang="ts">
  // The seven day toggles of a Habit's schedule (UX spec §7.3), shared by the
  // Practice form and "Change schedule". defaultChecked keeps choices made
  // before hydration.
  import { WEEKDAYS } from "#lib/practice-wording.ts";

  let { weekdays, describedBy }: { weekdays: readonly number[]; describedBy?: string } = $props();
</script>

<div class="days" aria-describedby={describedBy}>
  {#each WEEKDAYS as { day, short, long } (day)}
    <label class="day">
      <input type="checkbox" name="weekday" value={day} defaultChecked={weekdays.includes(day)} />
      <span aria-hidden="true">{short}</span><span class="visually-hidden">{long}</span>
    </label>
  {/each}
</div>

<style>
  .days {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .day {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-width: 44px;
    min-height: 44px;
    margin: 0;
    font-weight: 400;
  }
  .day input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
