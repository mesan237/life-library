<script lang="ts">
  // The fields of the Practice form (UX spec §7.3), shared by "Add a Practice" and "Edit".
  // Inputs use defaultValue / defaultChecked so text typed before hydration is kept.
  import { WEEKDAYS } from "#lib/practice-wording.ts";

  type Values = { kind: string; title: string; why: string; weekdays: readonly number[] };
  let { values }: { values: Values } = $props();
</script>

<label for="title">Title</label>
<input
  type="text"
  id="title"
  name="title"
  maxlength="120"
  required
  defaultValue={values.title}
  autocomplete="off"
/>

<fieldset class="kind">
  <legend>Kind</legend>
  <label class="choice">
    <input type="radio" name="kind" value="habit" defaultChecked={values.kind !== "action"} />
    Habit <span class="hint">repeats on a schedule</span>
  </label>
  <label class="choice">
    <input type="radio" name="kind" value="action" defaultChecked={values.kind === "action"} />
    Action <span class="hint">done once</span>
  </label>
</fieldset>

<fieldset class="schedule">
  <legend>Schedule</legend>
  <p class="hint" id="schedule-hint">
    For a Habit: the days it repeats. Tick all seven for every day.
  </p>
  <div class="days" aria-describedby="schedule-hint">
    {#each WEEKDAYS as { day, short, long } (day)}
      <label class="day">
        <input
          type="checkbox"
          name="weekday"
          value={day}
          defaultChecked={values.weekdays.includes(day)}
        />
        <span aria-hidden="true">{short}</span><span class="visually-hidden">{long}</span>
      </label>
    {/each}
  </div>
</fieldset>

<label for="why">Why <span class="optional">(optional)</span></label>
<textarea
  id="why"
  name="why"
  rows="3"
  maxlength="1000"
  placeholder="Why do you want to do this?"
  defaultValue={values.why}></textarea>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 1rem 0 0;
  }
  legend {
    font-weight: 600;
    padding: 0;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    font-weight: 400;
  }
  .choice input,
  .day input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }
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
  /* An Action has no schedule: hide the days once "Action" is chosen (no JavaScript needed). */
  :global(form:has(input[name="kind"][value="action"]:checked)) .schedule {
    display: none;
  }
  .optional {
    font-weight: 400;
    color: var(--muted);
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
