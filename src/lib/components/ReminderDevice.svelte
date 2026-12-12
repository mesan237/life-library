<script lang="ts">
  // "Turn on reminders on this device" (UX spec §7.10). Push needs a click (browsers
  // ask for permission only after a user gesture) and the service worker, so this
  // part works once the page's JavaScript has started.
  import { IOS_REMINDER_NOTE } from "#lib/reminder-wording.ts";
  import { onMount } from "svelte";

  let { publicKey }: { publicKey: string | null } = $props();

  type Status = "checking" | "unsupported" | "off" | "on" | "denied" | "working";
  let status = $state<Status>("checking");
  let message = $state("");

  /** The VAPID key as the bytes PushManager.subscribe expects. */
  function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
    const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const binary = atob(base64);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  /** The service worker's registration, or null if it isn't there within 5 s. */
  async function registration(): Promise<ServiceWorkerRegistration | null> {
    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => {
        resolve(null);
      }, 5000)
    );
    return Promise.race([navigator.serviceWorker.ready, timeout]);
  }

  const store = (subscription: PushSubscription) =>
    fetch("/api/push-subscription", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });

  onMount(() => {
    void (async () => {
      if (
        !publicKey ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        status = "unsupported";
        return;
      }
      const ready = await registration();
      if (!ready) {
        status = "unsupported";
        return;
      }
      const existing = await ready.pushManager.getSubscription();
      if (existing) {
        // Make sure the server has it for this account (another may have used this device).
        await store(existing).catch(() => undefined);
        status = "on";
      } else status = Notification.permission === "denied" ? "denied" : "off";
    })();
  });

  async function turnOn() {
    if (!publicKey) return;
    status = "working";
    message = "";
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        status = "denied";
        return;
      }
      const ready = await registration();
      if (!ready) throw new Error("no service worker");
      const subscription = await ready.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      });
      const response = await store(subscription);
      if (!response.ok) {
        await subscription.unsubscribe();
        throw new Error("not stored");
      }
      status = "on";
    } catch {
      message = "Reminders couldn't be turned on in this browser. Try again later.";
      status = "off";
    }
  }

  async function turnOff() {
    status = "working";
    message = "";
    try {
      const ready = await registration();
      const subscription = await ready?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push-subscription", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      status = "off";
    } catch {
      message = "Reminders couldn't be turned off. Check your connection and try again.";
      status = "on";
    }
  }
</script>

<section class="panel" aria-labelledby="device-title">
  <h2 id="device-title">Reminders on this device</h2>
  {#if !publicKey}
    <p class="hint">Reminders aren't available on this server yet.</p>
  {:else if status === "checking"}
    <p class="hint">Checking this device…</p>
  {:else if status === "unsupported"}
    <p>This browser can't receive reminders.</p>
    <p class="hint">{IOS_REMINDER_NOTE}</p>
  {:else if status === "denied"}
    <p>
      Notifications are blocked for Life Library in this browser. Allow them in the browser's site
      settings, then come back here.
    </p>
  {:else}
    <p aria-live="polite">
      {status === "on" ? "Reminders are on for this device." : "Reminders are off for this device."}
    </p>
    {#if message}<p class="error" role="alert">{message}</p>{/if}
    <p>
      {#if status === "on"}
        <button class="secondary" type="button" onclick={turnOff}>Turn off on this device</button>
      {:else}
        <button type="button" disabled={status === "working"} onclick={turnOn}>
          Turn on reminders on this device
        </button>
      {/if}
    </p>
  {/if}
</section>
