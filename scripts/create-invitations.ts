// Operator script: prints new single-use invitation codes.
//   npm run invite            → 1 code
//   npm run invite -- 5       → 5 codes
import { createInvitations, formatInvitationCode } from "../src/lib/server/account";
import { CONNECTION_LIMITS, connectDatabase } from "../src/lib/server/db";

const count = Number(process.argv[2] ?? "1");
if (!Number.isInteger(count) || count < 1 || count > 100) {
  console.error("Usage: npm run invite -- [count from 1 to 100]");
  process.exit(1);
}

const url = process.env["DATABASE_URL"];
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const { db, close } = await connectDatabase(url, {
  maxConnections: CONNECTION_LIMITS.script.db,
});
const codes = await createInvitations(db, count);
await close();
for (const code of codes) console.log(formatInvitationCode(code));
