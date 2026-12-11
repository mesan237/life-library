// Ticket 03: sign-up with Google needs an invitation code; returning Google users
// sign in without one. Google's token endpoint is faked; the rest is Better
// Auth's real flow (start, redirect to Google, callback).
import { randomUUID } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { invitations, users } from "../db/schema";
import { createFakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import {
  createAuth,
  createInvitations,
  getCurrentUser,
  signUp,
  startGoogleSignIn,
  startGoogleSignUp,
  type Auth,
  type AuthDependencies,
  type GoogleStart,
} from "./index";

const BASE_URL = "http://localhost:5173";

type GoogleProfile = { sub: string; email: string };

/** An unsigned ID token: Better Auth reads the profile from the token Google's endpoint returns. */
function idToken(profile: GoogleProfile): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return [
    part({ alg: "none", typ: "JWT" }),
    part({
      iss: "https://accounts.google.com",
      aud: "test-client-id",
      iat: now,
      exp: now + 3600,
      sub: profile.sub,
      email: profile.email,
      email_verified: true,
      name: "Test Person",
    }),
    "",
  ].join(".");
}

function cookieHeader(responseHeaders: Headers): string {
  return responseHeaders
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

describe("Google sign-in", () => {
  let database: TestDatabase;
  let auth: Auth;
  let deps: AuthDependencies;
  /** The profile Google's fake token endpoint answers with. */
  let profile: GoogleProfile;

  const newProfile = (): GoogleProfile => ({
    sub: randomUUID(),
    email: `google-${randomUUID()}@example.com`,
  });
  const newCode = async () => (await createInvitations(database.db, 1))[0] ?? "";

  /** The browser's return from Google to Better Auth's callback. Returns where it is sent next. */
  async function returnFromGoogle(start: GoogleStart) {
    const state = new URL(start.url).searchParams.get("state") ?? "";
    const response = await auth.handler(
      new Request(`${BASE_URL}/api/auth/callback/google?code=fake-code&state=${state}`, {
        headers: { cookie: cookieHeader(start.headers) },
      })
    );
    const location = response.headers.get("location") ?? "";
    return {
      location: new URL(location, BASE_URL),
      cookies: new Headers({ cookie: cookieHeader(response.headers) }),
    };
  }

  async function userCount(email: string) {
    const [row] = await database.db
      .select({ n: count() })
      .from(users)
      .where(eq(users.email, email));
    return row?.n ?? 0;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    auth = createAuth({
      db: database.db,
      secret: "test-secret-that-is-long-enough-for-better-auth",
      baseURL: BASE_URL,
      google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
    });
    deps = { auth, db: database.db, clock: createFakeClock() };
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({
          access_token: "fake-access-token",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "openid email profile",
          id_token: idToken(profile),
        });
      }
      return realFetch(input, init);
    });
  });

  afterEach(() => {
    profile = newProfile();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await database.close();
  });

  it("sends the browser to Google", async () => {
    const start = await startGoogleSignIn(auth, new Headers());
    expect(new URL(start.url).origin).toBe("https://accounts.google.com");
  });

  it("signs up with a valid invitation code and uses the code", async () => {
    profile = newProfile();
    const code = await newCode();
    const start = await startGoogleSignUp(
      deps,
      { invitationCode: code, acceptedDisclosure: true },
      new Headers()
    );
    if (!start.ok) throw new Error(start.reason);
    const back = await returnFromGoogle(start);

    expect(back.location.pathname).toBe("/library");
    const user = await getCurrentUser(deps, back.cookies);
    expect(user?.email).toBe(profile.email);
    const [invitation] = await database.db
      .select()
      .from(invitations)
      .where(eq(invitations.code, code));
    expect(invitation?.usedAt).not.toBeNull();
    expect(invitation?.usedByUserId).toBe(user?.id);

    // The code can't start another sign-up.
    expect(
      await startGoogleSignUp(
        deps,
        { invitationCode: code, acceptedDisclosure: true },
        new Headers()
      )
    ).toEqual({ ok: false, reason: "invitation_used" });
  });

  it("refuses to start without a valid code or the confirmation", async () => {
    expect(
      await startGoogleSignUp(
        deps,
        { invitationCode: "NOT-A-CODE", acceptedDisclosure: true },
        new Headers()
      )
    ).toEqual({ ok: false, reason: "invitation_invalid" });
    expect(
      await startGoogleSignUp(deps, { invitationCode: "", acceptedDisclosure: true }, new Headers())
    ).toEqual({ ok: false, reason: "invitation_invalid" });
    expect(
      await startGoogleSignUp(
        deps,
        { invitationCode: await newCode(), acceptedDisclosure: false },
        new Headers()
      )
    ).toEqual({ ok: false, reason: "disclosure_required" });
  });

  it("refuses the sign-up if the code was used while the person was at Google", async () => {
    profile = newProfile();
    const code = await newCode();
    const start = await startGoogleSignUp(
      deps,
      { invitationCode: code, acceptedDisclosure: true },
      new Headers()
    );
    if (!start.ok) throw new Error(start.reason);
    // Someone else signs up with the same code first.
    await signUp(
      auth,
      {
        invitationCode: code,
        email: `first-${randomUUID()}@example.com`,
        password: "correct horse battery",
        acceptedDisclosure: true,
      },
      new Headers()
    );

    const back = await returnFromGoogle(start);
    expect(back.location.pathname).toBe("/sign-up");
    expect(back.location.searchParams.get("error")).toBe("INVITATION_USED");
    expect(await userCount(profile.email)).toBe(0);
  });

  it("signs a returning Google user in without a code", async () => {
    profile = newProfile();
    const start = await startGoogleSignUp(
      deps,
      { invitationCode: await newCode(), acceptedDisclosure: true },
      new Headers()
    );
    if (!start.ok) throw new Error(start.reason);
    await returnFromGoogle(start);

    const back = await returnFromGoogle(await startGoogleSignIn(auth, new Headers()));
    expect(back.location.pathname).toBe("/library");
    expect((await getCurrentUser(deps, back.cookies))?.email).toBe(profile.email);
    expect(await userCount(profile.email)).toBe(1);
  });

  it("doesn't create an account from the sign-in page", async () => {
    profile = newProfile();
    const back = await returnFromGoogle(await startGoogleSignIn(auth, new Headers()));
    expect(back.location.pathname).toBe("/sign-in");
    expect(back.location.searchParams.get("error")).toBe("signup_disabled");
    expect(await userCount(profile.email)).toBe(0);
  });

  it("refuses a sign-up request made without the app's check, when it has no code", async () => {
    profile = newProfile();
    // Straight to Better Auth's endpoint, as a script could.
    const { headers, response } = await auth.api.signInSocial({
      body: {
        provider: "google",
        requestSignUp: true,
        callbackURL: "/library",
        errorCallbackURL: "/sign-up",
        disableRedirect: true,
        additionalData: { acceptedDisclosure: true },
      },
      headers: new Headers(),
      returnHeaders: true,
    });
    const back = await returnFromGoogle({ ok: true, url: response.url ?? "", headers });
    expect(back.location.searchParams.get("error")).toBe("INVITATION_INVALID");
    expect(await userCount(profile.email)).toBe(0);
  });

  it("doesn't link Google to a password account whose email was never verified", async () => {
    profile = newProfile();
    await signUp(
      auth,
      {
        invitationCode: await newCode(),
        email: profile.email,
        password: "correct horse battery",
        acceptedDisclosure: true,
      },
      new Headers()
    );
    const back = await returnFromGoogle(await startGoogleSignIn(auth, new Headers()));
    expect(back.location.pathname).toBe("/sign-in");
    expect(back.location.searchParams.get("error")).toBe("account_not_linked");
    expect(await getCurrentUser(deps, back.cookies)).toBeNull();
  });
});
