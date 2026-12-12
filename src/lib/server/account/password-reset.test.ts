// Ticket 03: password reset by email, and throttling of sign-in and reset.
import { count, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { authAttempts, verifications } from "../db/schema";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeMailer, type FakeMailer } from "../testing/fake-mailer";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import {
  createAuth,
  createInvitations,
  getCurrentUser,
  pruneAuthAttempts,
  purgeDueAccounts,
  requestPasswordReset,
  resetPassword,
  scheduleDeletion,
  signIn,
  signUp,
  THROTTLE_RULES,
  type Auth,
  type AuthDependencies,
} from "./index";

const BASE_URL = "http://localhost:5173";
const MINUTE = 60_000;
const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "a brand new passphrase";

function cookieHeaders(responseHeaders: Headers): Headers {
  const cookie = responseHeaders
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

describe("password reset and throttling", () => {
  let database: TestDatabase;
  let auth: Auth;
  let mailer: FakeMailer;
  let clock: FakeClock;
  let deps: AuthDependencies;
  let counter = 0;
  // Each test uses its own IP address, so per-IP counts don't leak between tests.
  const newIp = () => `203.0.113.${String(++counter)}`;

  async function newUser() {
    const email = `reset${String(++counter)}@example.com`;
    const [code = ""] = await createInvitations(database.db, 1);
    const result = await signUp(
      auth,
      { invitationCode: code, email, password: PASSWORD, acceptedDisclosure: true },
      new Headers()
    );
    if (!result.ok) throw new Error(result.reason);
    return { email, cookies: cookieHeaders(result.headers) };
  }

  /** The token in the newest reset email sent to `email`. */
  function tokenSentTo(email: string): string {
    const mail = mailer.sent.filter((m) => m.to === email && m.kind === "password_reset").at(-1);
    const match = /\/reset-password\?token=([^\s]+)/.exec(mail?.text ?? "");
    if (!match?.[1]) throw new Error("no reset email");
    return decodeURIComponent(match[1]);
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    mailer = createFakeMailer();
    clock = createFakeClock();
    auth = createAuth({
      db: database.db,
      secret: "test-secret-that-is-long-enough-for-better-auth",
      baseURL: BASE_URL,
      mailer,
    });
    deps = { auth, db: database.db, clock };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await database.close();
  });

  describe("reset", () => {
    it("emails a link, sets the new password once, and ends every session", async () => {
      const { email, cookies } = await newUser();
      expect(await requestPasswordReset(deps, email, newIp())).toEqual({ ok: true });

      const mail = mailer.sent.at(-1);
      expect(mail).toMatchObject({
        kind: "password_reset",
        to: email,
        subject: "Reset your Life Library password",
      });
      expect(mail?.text).toContain(`${BASE_URL}/reset-password?token=`);
      expect(mail?.text).toContain("This link works for 1 hour.");

      const token = tokenSentTo(email);
      expect(await resetPassword(auth, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: true });

      expect(await getCurrentUser(deps, cookies)).toBeNull();
      const ip = newIp();
      expect((await signIn(deps, { email, password: PASSWORD }, new Headers(), ip)).ok).toBe(false);
      expect((await signIn(deps, { email, password: NEW_PASSWORD }, new Headers(), ip)).ok).toBe(
        true
      );

      // The link works once.
      expect(await resetPassword(auth, { token, newPassword: "yet another passphrase" })).toEqual({
        ok: false,
        reason: "invalid_token",
      });
    });

    it("answers the same for an email without an account, and sends nothing", async () => {
      const before = mailer.sent.length;
      expect(await requestPasswordReset(deps, "nobody-here@example.com", newIp())).toEqual({
        ok: true,
      });
      expect(mailer.sent.length).toBe(before);
    });

    it("refuses a link after 1 hour", async () => {
      const { email } = await newUser();
      const { email: other } = await newUser();
      // Better Auth reads the system clock for reset links, not the Clock port.
      vi.useFakeTimers({ toFake: ["Date"] });
      const start = new Date("2026-03-01T10:00:00Z");
      vi.setSystemTime(start);
      await requestPasswordReset(deps, email, newIp());
      await requestPasswordReset(deps, other, newIp());

      vi.setSystemTime(new Date(start.getTime() + 59 * MINUTE));
      expect(
        await resetPassword(auth, { token: tokenSentTo(other), newPassword: NEW_PASSWORD })
      ).toEqual({ ok: true });

      vi.setSystemTime(new Date(start.getTime() + 61 * MINUTE));
      expect(
        await resetPassword(auth, { token: tokenSentTo(email), newPassword: NEW_PASSWORD })
      ).toEqual({ ok: false, reason: "invalid_token" });
    });

    it("refuses an unknown token and a short password", async () => {
      expect(
        await resetPassword(auth, { token: "not-a-token", newPassword: NEW_PASSWORD })
      ).toEqual({ ok: false, reason: "invalid_token" });
      const { email } = await newUser();
      await requestPasswordReset(deps, email, newIp());
      expect(
        await resetPassword(auth, { token: tokenSentTo(email), newPassword: "short" })
      ).toEqual({ ok: false, reason: "password_too_short" });
    });

    it("refuses a malformed email address", async () => {
      expect(await requestPasswordReset(deps, "not an email", newIp())).toEqual({
        ok: false,
        reason: "email_invalid",
      });
    });

    it("deletes the account's reset links when the account is purged", async () => {
      const { email } = await newUser();
      await requestPasswordReset(deps, email, newIp());
      const token = tokenSentTo(email);
      const [user] = await database.db.query.users.findMany({
        where: (u, { eq: equals }) => equals(u.email, email),
      });
      if (!user) throw new Error("no user");

      const purgeClock = createFakeClock(new Date());
      await scheduleDeletion({ db: database.db, clock: purgeClock, mailer }, user.id);
      purgeClock.advance(15 * 24 * 60 * MINUTE);
      await purgeDueAccounts({ db: database.db, clock: purgeClock });

      const [left] = await database.db
        .select({ n: count() })
        .from(verifications)
        .where(eq(verifications.identifier, `reset-password:${token}`));
      expect(left?.n).toBe(0);
    });
  });

  describe("throttling", () => {
    it("refuses sign-in after 5 failures for an email, even with the right password, for 15 minutes", async () => {
      const { email } = await newUser();
      const rule = THROTTLE_RULES.sign_in;
      for (let i = 0; i < rule.perEmail; i++) {
        // A different IP address each time: the email alone triggers the limit.
        expect(
          await signIn(deps, { email, password: "wrong password!" }, new Headers(), newIp())
        ).toEqual({ ok: false, reason: "invalid_credentials" });
      }
      // The email's case and spaces don't matter.
      const upper = `  ${email.toUpperCase()} `;
      expect(
        await signIn(deps, { email: upper, password: PASSWORD }, new Headers(), newIp())
      ).toEqual({ ok: false, reason: "throttled" });

      clock.advance(rule.windowMs);
      expect((await signIn(deps, { email, password: PASSWORD }, new Headers(), newIp())).ok).toBe(
        true
      );
    });

    // 22 sign-ins, each hashing a password (Better Auth hashes even for an unknown
    // email, so timing doesn't reveal accounts). About 3 s alone, but over 13 s when
    // every test file runs at once, close to the 15 s default: hence its own limit.
    it(
      "refuses sign-in from an IP address after 20 failures across emails",
      { timeout: 60_000 },
      async () => {
        const ip = newIp();
        for (let i = 0; i < THROTTLE_RULES.sign_in.perIp; i++) {
          await signIn(
            deps,
            { email: `guess${String(i)}@example.com`, password: "wrong password!" },
            new Headers(),
            ip
          );
        }
        const { email } = await newUser();
        expect(await signIn(deps, { email, password: PASSWORD }, new Headers(), ip)).toEqual({
          ok: false,
          reason: "throttled",
        });
        // Another address is not affected.
        expect((await signIn(deps, { email, password: PASSWORD }, new Headers(), newIp())).ok).toBe(
          true
        );
      }
    );

    it("doesn't count successful sign-ins", async () => {
      const { email } = await newUser();
      const ip = newIp();
      for (let i = 0; i < THROTTLE_RULES.sign_in.perEmail + 2; i++) {
        expect((await signIn(deps, { email, password: PASSWORD }, new Headers(), ip)).ok).toBe(
          true
        );
      }
    });

    it("limits reset requests to 3 an hour per email, with or without an account", async () => {
      const { email } = await newUser();
      for (const address of [email, "no-account-here@example.com"]) {
        const sentBefore = mailer.sent.length;
        for (let i = 0; i < THROTTLE_RULES.password_reset.perEmail; i++) {
          expect(await requestPasswordReset(deps, address, newIp())).toEqual({ ok: true });
        }
        expect(await requestPasswordReset(deps, address, newIp())).toEqual({
          ok: false,
          reason: "throttled",
        });
        const sent = mailer.sent.length - sentBefore;
        expect(sent).toBe(address === email ? THROTTLE_RULES.password_reset.perEmail : 0);
      }
      clock.advance(THROTTLE_RULES.password_reset.windowMs);
      expect(await requestPasswordReset(deps, email, newIp())).toEqual({ ok: true });
    });

    it("limits reset requests to 10 an hour per IP address", async () => {
      const ip = newIp();
      for (let i = 0; i < THROTTLE_RULES.password_reset.perIp; i++) {
        await requestPasswordReset(deps, `someone${String(i)}@example.com`, ip);
      }
      expect(await requestPasswordReset(deps, "someone-else@example.com", ip)).toEqual({
        ok: false,
        reason: "throttled",
      });
    });

    it("stores hashes, not email or IP addresses, and prunes attempts after a day", async () => {
      const email = "stored-as-hash@example.com";
      const ip = newIp();
      await requestPasswordReset(deps, email, ip);
      const rows = await database.db.select({ key: authAttempts.key }).from(authAttempts);
      expect(rows.some((row) => row.key.includes(email) || row.key.includes(ip))).toBe(false);

      clock.advance(24 * 60 * MINUTE + 1);
      await pruneAuthAttempts({ db: database.db, clock });
      const [left] = await database.db.select({ n: count() }).from(authAttempts);
      expect(left?.n).toBe(0);
    });
  });
});
