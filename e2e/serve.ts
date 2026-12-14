// Starts the production build for the Playwright tests: a fresh PGlite database,
// invitation codes (written to e2e/.state/invitation.txt for the tests), the
// fake model, and `node build` on port 4173. Run `npm run build` first.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInvitations, formatInvitationCode } from "../src/lib/server/account";
import { connectDatabase } from "../src/lib/server/db";
import { generateVAPIDKeys } from "web-push";

const PORT = "4173";
const origin = `http://localhost:${PORT}`;
const databaseUrl = `pglite:${mkdtempSync(join(tmpdir(), "life-library-e2e-"))}`;

// A PGlite folder can't be shared between processes: create the code, then close.
const { db, close } = await connectDatabase(databaseUrl);
const codes = await createInvitations(db, 1000);
await close();
mkdirSync("e2e/.state", { recursive: true });
writeFileSync("e2e/.state/invitations.txt", codes.map(formatInvitationCode).join("\n"));

// A throwaway key pair, so Settings offers reminders.
const vapid = generateVAPIDKeys();

const server = spawn(process.execPath, ["build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    PORT,
    ORIGIN: origin,
    // Throttling counts per client address (ticket 03). Tests that need one send
    // their own; for the others the address is unknown and only emails count.
    ADDRESS_HEADER: "x-forwarded-for",
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-0000",
    AI_MODEL: "fake:echo",
    TEST_CLOCK: "1",
    EMBEDDINGS: "fake",
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: "mailto:e2e@example.com",
  },
});
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => process.exit(code ?? 0));
