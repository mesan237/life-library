import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { systemClock } from "../clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import {
  createAuth,
  createInvitations,
  getCurrentUser,
  getSettings,
  signIn,
  signOut,
  signUp,
  type Auth,
  type SignUpInput,
} from "./index";

const DAY = 24 * 60 * 60 * 1000;

/** Turns the Set-Cookie headers of a response into a Cookie header for the next request. */
function cookieHeaders(responseHeaders: Headers): Headers {
  const cookie = responseHeaders
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

describe("account", () => {
  let database: TestDatabase;
  let auth: Auth;
  let emailCounter = 0;

  const uniqueEmail = () => `person${String(++emailCounter)}@example.com`;
  const newCode = async () => (await createInvitations(database.db, 1))[0] ?? "";
  const input = async (overrides: Partial<SignUpInput> = {}): Promise<SignUpInput> => ({
    invitationCode: await newCode(),
    email: uniqueEmail(),
    password: "correct horse battery",
    acceptedDisclosure: true,
    ...overrides,
  });

  beforeAll(async () => {
    database = await createTestDatabase();
    auth = createAuth({
      db: database.db,
      secret: "test-secret-that-is-long-enough-for-better-auth",
      baseURL: "http://localhost:5173",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await database.close();
  });

  describe("invitations", () => {
    it("creates distinct single-use codes", async () => {
      const codes = await createInvitations(database.db, 5);
      expect(new Set(codes).size).toBe(5);
      for (const code of codes) expect(code).toMatch(/^[A-Z0-9]{12}$/);
    });
  });

  describe("sign-up", () => {
    it("creates the account with default settings and signs the user in", async () => {
      const details = await input();
      const result = await signUp(auth, details, new Headers());

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const user = await getCurrentUser({ auth, db: database.db }, cookieHeaders(result.headers));
      expect(user).toMatchObject({
        email: details.email,
        aiEnabled: true,
        preferredLanguage: "en",
      });
      if (!user) return;
      expect(await getSettings(database.db, user.id)).toEqual({
        aiEnabled: true,
        preferredLanguage: "en",
        deletionScheduled: false,
      });
    });

    it("accepts the code as typed on a phone: lower case, spaces and dashes", async () => {
      const code = await newCode();
      const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4, 8)} ${code.slice(8)}`;
      const result = await signUp(auth, await input({ invitationCode: typed }), new Headers());
      expect(result.ok).toBe(true);
    });

    it("refuses a missing or unknown code and creates no account", async () => {
      const missing = await input({ invitationCode: "" });
      expect(await signUp(auth, missing, new Headers())).toEqual({
        ok: false,
        reason: "invitation_invalid",
      });
      expect(
        await signUp(auth, await input({ invitationCode: "NOPE-NOPE-NOPE" }), new Headers())
      ).toEqual({
        ok: false,
        reason: "invitation_invalid",
      });
      expect(
        await signIn({ auth, db: database.db, clock: systemClock }, missing, new Headers(), null)
      ).toEqual({
        ok: false,
        reason: "invalid_credentials",
      });
    });

    it("refuses a code that was already used", async () => {
      const first = await input();
      await signUp(auth, first, new Headers());
      const second = await signUp(
        auth,
        await input({ invitationCode: first.invitationCode }),
        new Headers()
      );
      expect(second).toEqual({ ok: false, reason: "invitation_used" });
    });

    it("lets only one of two simultaneous sign-ups use the same code", async () => {
      const code = await newCode();
      const results = await Promise.all([
        signUp(auth, await input({ invitationCode: code }), new Headers()),
        signUp(auth, await input({ invitationCode: code }), new Headers()),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok)).toEqual([
        { ok: false, reason: "invitation_used" },
      ]);
    });

    it("refuses an email that already has an account, without using up the code", async () => {
      const existing = await input();
      await signUp(auth, existing, new Headers());

      const code = await newCode();
      const clash = await signUp(
        auth,
        await input({ invitationCode: code, email: existing.email }),
        new Headers()
      );
      expect(clash).toEqual({ ok: false, reason: "email_taken" });
      expect((await signUp(auth, await input({ invitationCode: code }), new Headers())).ok).toBe(
        true
      );
    });

    it("refuses a password shorter than 10 characters, without using up the code", async () => {
      const code = await newCode();
      const short = await signUp(
        auth,
        await input({ invitationCode: code, password: "123456789" }),
        new Headers()
      );
      expect(short).toEqual({ ok: false, reason: "password_too_short" });
      expect((await signUp(auth, await input({ invitationCode: code }), new Headers())).ok).toBe(
        true
      );
    });

    it("requires the disclosure to be accepted", async () => {
      const result = await signUp(auth, await input({ acceptedDisclosure: false }), new Headers());
      expect(result).toEqual({ ok: false, reason: "disclosure_required" });
    });

    it("guards the raw sign-up endpoint too, not only the form", async () => {
      const post = (body: Record<string, unknown>) =>
        auth.handler(
          new Request("http://localhost:5173/api/auth/sign-up/email", {
            method: "POST",
            headers: { "content-type": "application/json", origin: "http://localhost:5173" },
            body: JSON.stringify({
              name: "",
              email: uniqueEmail(),
              password: "correct horse battery",
              ...body,
            }),
          })
        );

      const withoutCode = await post({ acceptedDisclosure: true });
      expect(withoutCode.status).toBe(403);
      expect(await withoutCode.json()).toMatchObject({ code: "INVITATION_INVALID" });

      const withoutDisclosure = await post({ invitationCode: await newCode() });
      expect(await withoutDisclosure.json()).toMatchObject({ code: "DISCLOSURE_REQUIRED" });

      const valid = await post({ invitationCode: await newCode(), acceptedDisclosure: true });
      expect(valid.status).toBe(200);
    });

    it("ignores settings sent with the sign-up request", async () => {
      const response = await auth.handler(
        new Request("http://localhost:5173/api/auth/sign-up/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:5173" },
          body: JSON.stringify({
            name: "",
            email: uniqueEmail(),
            password: "correct horse battery",
            invitationCode: await newCode(),
            acceptedDisclosure: true,
            aiEnabled: false,
          }),
        })
      );
      expect(response.status).toBe(200);
      const user = await getCurrentUser({ auth, db: database.db }, cookieHeaders(response.headers));
      expect(user?.aiEnabled).toBe(true);
    });
  });

  describe("sessions", () => {
    async function signedUp() {
      const details = await input();
      const result = await signUp(auth, details, new Headers());
      if (!result.ok) throw new Error(result.reason);
      return { details, cookies: cookieHeaders(result.headers) };
    }

    it("signs in with the right password only", async () => {
      const { details } = await signedUp();
      expect(
        (await signIn({ auth, db: database.db, clock: systemClock }, details, new Headers(), null))
          .ok
      ).toBe(true);
      expect(
        await signIn(
          { auth, db: database.db, clock: systemClock },
          { ...details, password: "wrong password!" },
          new Headers(),
          null
        )
      ).toEqual({
        ok: false,
        reason: "invalid_credentials",
      });
    });

    it("identifies each user only by their own session", async () => {
      const alice = await signedUp();
      const bob = await signedUp();

      expect((await getCurrentUser({ auth, db: database.db }, alice.cookies))?.email).toBe(
        alice.details.email
      );
      expect((await getCurrentUser({ auth, db: database.db }, bob.cookies))?.email).toBe(
        bob.details.email
      );
      expect(
        await getCurrentUser(
          { auth, db: database.db },
          new Headers({ cookie: "better-auth.session_token=forged" })
        )
      ).toBeNull();
      expect(await getCurrentUser({ auth, db: database.db }, new Headers())).toBeNull();
    });

    it("signs out one device without affecting other sessions", async () => {
      const { details, cookies: phone } = await signedUp();
      const laptopResult = await signIn(
        { auth, db: database.db, clock: systemClock },
        details,
        new Headers(),
        null
      );
      if (!laptopResult.ok) throw new Error("sign-in failed");
      const laptop = cookieHeaders(laptopResult.headers);

      await signOut(auth, phone);

      expect(await getCurrentUser({ auth, db: database.db }, phone)).toBeNull();
      expect((await getCurrentUser({ auth, db: database.db }, laptop))?.email).toBe(details.email);
    });

    it("keeps a session alive for 30 days, renewed while it is used", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T12:00:00Z") });
      const { cookies } = await signedUp();

      vi.setSystemTime(new Date(Date.now() + 20 * DAY));
      expect(await getCurrentUser({ auth, db: database.db }, cookies)).not.toBeNull(); // used on day 20: renewed

      vi.setSystemTime(new Date(Date.now() + 25 * DAY));
      expect(await getCurrentUser({ auth, db: database.db }, cookies)).not.toBeNull(); // day 45, 25 days after last use

      vi.setSystemTime(new Date(Date.now() + 31 * DAY));
      expect(await getCurrentUser({ auth, db: database.db }, cookies)).toBeNull(); // 31 days unused: expired
    });
  });
});
