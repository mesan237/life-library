// See https://svelte.dev/docs/kit/types#app.d.ts
import "@total-typescript/ts-reset";
import type { CurrentUser } from "#lib/server/account/index.ts";

declare global {
  namespace App {
    // SvelteKit merges into App.Locals, which needs an interface.
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
    interface Locals {
      /** The signed-in user, or null. Set for every request in hooks.server.ts. */
      user: CurrentUser | null;
    }
  }
}

export {};
