<script lang="ts">
  import QuotaNotice from "#lib/components/QuotaNotice.svelte";
  import ReminderDevice from "#lib/components/ReminderDevice.svelte";
  import { REMINDER_TIMES } from "#lib/reminder-wording.ts";
  import { resolve } from "$app/paths";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  // The Capture pages kept for offline use hold this account's data (its Sources).
  // Captures still waiting stay on the device and are sent after the next sign-in.
  function forgetOfflinePages() {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.controller?.postMessage("clear-pages");
  }
</script>

<svelte:head>
  <title>Settings · Life Library</title>
</svelte:head>

<h1>Settings</h1>

{#if data.saved}<p class="toast" role="status">Settings saved.</p>{/if}
{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}

<form method="POST" action="?/save" class="panel">
  <h2>AI processing</h2>
  <p class="switch">
    <input
      type="checkbox"
      id="ai-enabled"
      name="aiEnabled"
      checked={data.settings.aiEnabled}
      aria-describedby="ai-hint"
    />
    <label for="ai-enabled">Process my Discoveries with AI</label>
  </p>
  <p id="ai-hint" class="hint">
    Turning it off: new Discoveries won't be processed and nothing is sent to AI or search services.
    Everything you've already got stays. When you turn AI back on, earlier Discoveries are processed
    only if you retry them.
    {#if data.searchByMeaning}
      Search by meaning and Related Discoveries keep working, because they run on our own server.
    {/if}
  </p>

  <label for="language">Language for AI text</label>
  <select id="language" name="preferredLanguage">
    <option value="en" selected={data.settings.preferredLanguage === "en"}>English</option>
    <option value="fr" lang="fr" selected={data.settings.preferredLanguage === "fr"}>
      Français
    </option>
  </select>
  <p class="hint">Summaries and explanations are written in this language.</p>

  <p><button type="submit">Save settings</button></p>
</form>

<form method="POST" action="?/savePractices" class="panel" aria-labelledby="practices-title">
  <h2 id="practices-title">Practices</h2>
  {#if form?.practiceMessage}<p class="error" role="alert">{form.practiceMessage}</p>{/if}
  <label for="time-zone">Time zone</label>
  <select id="time-zone" name="timeZone" aria-describedby="time-zone-hint">
    {#each data.timeZones as zone (zone)}
      <option value={zone} selected={(data.practice.timeZone ?? "UTC") === zone}>{zone}</option>
    {/each}
  </select>
  <p id="time-zone-hint" class="hint">
    {data.practice.timeZoneChosen
      ? "Your days on Today follow this zone."
      : "Set from your device. Your days on Today follow this zone."}
  </p>

  <label for="experiment-limit">Habits in an Experiment at once</label>
  <input
    type="number"
    id="experiment-limit"
    name="experimentLimit"
    min={data.limitRange.min}
    max={data.limitRange.max}
    step="1"
    required
    defaultValue={data.practice.experimentLimit}
    aria-describedby="limit-hint"
  />
  <p id="limit-hint" class="hint">
    From 1 to 10. Lowering it ends nothing: it only stops new Experiments until fewer are running.
  </p>

  <label for="reminder-time">Daily reminder</label>
  <select id="reminder-time" name="reminderTime" aria-describedby="reminder-hint">
    <option value="" selected={data.practice.reminderTime === null}>Off</option>
    {#each REMINDER_TIMES as time (time.minutes)}
      <option value={time.minutes} selected={data.practice.reminderTime === time.minutes}>
        {time.label}
      </option>
    {/each}
  </select>
  <p id="reminder-hint" class="hint">
    At this time, if Habits scheduled that day aren't all done, you get “2 Habits left today” on the
    devices where you turn reminders on.
  </p>
  <p><button type="submit">Save Practice settings</button></p>
</form>

<ReminderDevice publicKey={data.vapidPublicKey} />

<section class="panel" aria-labelledby="quota-title">
  <h2 id="quota-title">AI quota</h2>
  <meter id="quota" min="0" max="1" low="0.8" high="0.95" optimum="0" value={data.quota.share}
  ></meter>
  <p><label for="quota" class="quota-text"><QuotaNotice {...data.quota} /></label></p>
</section>

<section class="panel" aria-labelledby="export-title">
  <h2 id="export-title">Your data</h2>
  <p>
    Download everything you have in Life Library as one JSON file: your Captures, Discoveries,
    Notes, Sources, Categories, Tags, Claims, Evaluations and their evidence, and your settings.
  </p>
  <!-- A full load (not client routing) so the browser downloads the file. -->
  <p>
    <a class="button" href={resolve("/(app)/settings/export")} download data-sveltekit-reload>
      Export my data
    </a>
  </p>
</section>

<section class="panel" aria-labelledby="delete-title">
  <h2 id="delete-title">Delete my account</h2>
  <p>
    Your account and everything in it will be deleted after 14 days. Until then you can cancel by
    signing in. You may want to <a
      href={resolve("/(app)/settings/export")}
      download
      data-sveltekit-reload
    >
      export your data
    </a> first.
  </p>
  <form method="POST" action="?/deleteAccount" onsubmit={forgetOfflinePages}>
    {#if form?.deleteMessage}
      <p class="error" role="alert">{form.deleteMessage}</p>
    {/if}
    <label for="confirmation">Type DELETE to confirm</label>
    <input
      type="text"
      id="confirmation"
      name="confirmation"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      required
    />
    <p><button type="submit" class="danger">Delete my account</button></p>
  </form>
</section>

<section class="panel">
  <p>Signed in as <strong>{data.email}</strong></p>
  <form method="POST" action="?/signOut" onsubmit={forgetOfflinePages}>
    <button type="submit">Sign out</button>
  </form>
</section>

<p><a href={resolve("/services")}>Services we use</a></p>

<style>
  .danger {
    background: var(--danger);
    color: var(--surface);
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0.5rem 1.25rem;
    border-radius: 8px;
    background: var(--accent);
    color: #fff;
    font-weight: 600;
    text-decoration: none;
  }
  h2 {
    font-size: 1.1rem;
    margin-top: 0;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 44px;
    margin: 0;
  }
  .switch input {
    width: 1.5rem;
    height: 1.5rem;
    margin: 0;
  }
  .switch label {
    margin: 0;
  }
  meter {
    width: 100%;
    height: 1rem;
  }
  .quota-text {
    font-weight: 400;
    margin: 0;
  }
  .toast {
    background: var(--panel);
    border-radius: 8px;
    padding: 0.5rem 1rem;
    font-weight: 600;
  }
</style>
