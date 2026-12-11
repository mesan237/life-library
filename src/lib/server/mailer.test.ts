// Ticket 03: the Resend adapter of the Mailer port.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createResendMailer, type Mail } from "./mailer";

const mail: Mail = {
  kind: "password_reset",
  to: "person@example.com",
  subject: "Reset your Life Library password",
  text: "Open this link: https://example.com/reset-password?token=secret-token",
};

/** Everything written to the logs while `run` runs. */
async function logsDuring(run: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const capture = (chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, "write").mockImplementation(capture);
  vi.spyOn(process.stderr, "write").mockImplementation(capture);
  await run();
  vi.restoreAllMocks();
  return lines.join("");
}

describe("Resend mailer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("posts the message to Resend's API with the key", async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ id: "1" })));
    const mailer = createResendMailer({
      apiKey: "re_test",
      from: "Life Library <hello@example.com>",
      fetch: fetchFn,
    });
    const logs = await logsDuring(() => mailer.send(mail));

    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer re_test");
    expect(JSON.parse(init?.body as string)).toEqual({
      from: "Life Library <hello@example.com>",
      to: ["person@example.com"],
      subject: mail.subject,
      text: mail.text,
    });
    expect(logs).toContain('"event":"mail.sent"');
  });

  it("logs a refused or failed send without throwing, and without the address or text", async () => {
    for (const fetchFn of [
      () => Promise.resolve(new Response("{}", { status: 422 })),
      () => Promise.reject(new TypeError("fetch failed")),
    ]) {
      const mailer = createResendMailer({
        apiKey: "re_test",
        from: "x@example.com",
        fetch: fetchFn,
      });
      const logs = await logsDuring(() => mailer.send(mail));
      expect(logs).toContain('"event":"mail.send_failed"');
      expect(logs).toContain('"kind":"password_reset"');
      expect(logs).not.toContain("person@example.com");
      expect(logs).not.toContain("secret-token");
    }
  });
});
