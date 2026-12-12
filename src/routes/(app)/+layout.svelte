<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import ConnectionBanner from "#lib/components/ConnectionBanner.svelte";
  import type { LayoutProps } from "./$types";

  let { children, data }: LayoutProps = $props();

  // Tell the server this device's time zone once per account (M2 spec decision 3).
  // It keeps it only while the account has none, so a zone chosen in Settings stays.
  $effect(() => {
    const key = `time-zone-sent:${data.userId}`;
    try {
      if (localStorage.getItem(key)) return;
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      void fetch("/api/time-zone", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ timeZone }),
      })
        .then((response) => {
          if (response.ok) localStorage.setItem(key, timeZone);
        })
        // Offline: the next page tries again.
        .catch(() => undefined);
    } catch {
      // Private browsing without storage: try again on the next page.
    }
  });

  // UX spec §2: bottom bar on phones, left rail from 768 px. Five items fit 360 px.
  const items = [
    { route: "/(app)/library", path: "/library", label: "Library" },
    { route: "/(app)/capture", path: "/capture", label: "Capture", primary: true },
    { route: "/(app)/today", path: "/today", label: "Today" },
    { route: "/(app)/search", path: "/search", label: "Search" },
    { route: "/(app)/settings", path: "/settings", label: "Settings" },
  ] as const;
</script>

<div class="shell">
  <nav aria-label="Main">
    {#each items as item (item.route)}
      <a
        href={resolve(item.route)}
        class:primary={"primary" in item}
        aria-current={page.url.pathname.startsWith(item.path) ? "page" : undefined}
      >
        {item.label}
      </a>
    {/each}
  </nav>
  <main>
    <ConnectionBanner userId={data.userId} />
    {@render children()}
  </main>
</div>

<style>
  .shell {
    min-height: 100vh;
  }
  main {
    max-width: 48rem;
    margin: 0 auto;
    padding: 1.5rem 1rem 6rem;
  }
  nav {
    position: fixed;
    inset: auto 0 0 0;
    display: flex;
    justify-content: space-around;
    gap: 0.25rem;
    background: var(--panel);
    border-top: 1px solid var(--border);
    padding: 0.25rem;
  }
  nav a {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 0;
    min-width: 0;
    min-height: 48px;
    padding: 0 0.25rem;
    font-size: 0.9375rem;
    border-radius: 8px;
    color: var(--text);
    text-decoration: none;
    font-weight: 600;
  }
  nav a[aria-current="page"] {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  nav a.primary {
    background: var(--accent);
    color: #fff;
  }
  @media (min-width: 768px) {
    .shell {
      display: grid;
      grid-template-columns: 12rem 1fr;
    }
    nav {
      position: sticky;
      top: 0;
      height: 100vh;
      flex-direction: column;
      justify-content: flex-start;
      gap: 0.5rem;
      border-top: 0;
      border-right: 1px solid var(--border);
      padding: 1rem;
    }
    nav a {
      flex: none;
      justify-content: flex-start;
      padding: 0 0.75rem;
      font-size: 1rem;
    }
    main {
      margin: 0;
      padding-bottom: 2rem;
    }
  }
</style>
