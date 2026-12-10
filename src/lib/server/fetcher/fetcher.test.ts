import { readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHttpFetcher, isPublicAddress, readableText } from "./index";

const PARAGRAPH =
  "Sleeping in a cool, dark room helps most adults fall asleep faster and wake less often during the night. ";
const ARTICLE = `<!doctype html><html><head><title>Sleep better · Example News</title></head><body>
<nav><a href="/">Home</a> <a href="/subscribe">Subscribe</a></nav>
<article><h1>Sleep better tonight</h1>
<p>${PARAGRAPH.repeat(3)}</p>
<p>${PARAGRAPH.repeat(2)} Café au lait after noon may keep you awake.</p>
</article><footer>© Example News</footer></body></html>`;

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

/** A local test server: every path is a scenario. */
function handle(path: string, response: ServerResponse) {
  const html = (body: string, headers: Record<string, string> = {}) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...headers });
    response.end(body);
  };
  switch (path.startsWith("/oembed") ? "/oembed" : path) {
    case "/article": {
      html(ARTICLE);
      return;
    }
    case "/latin1": {
      response.writeHead(200, { "Content-Type": "text/html; charset=iso-8859-1" });
      return response.end(Buffer.from(ARTICLE.replace("Café", "Café"), "latin1"));
    }
    case "/redirect-to-article":
      response.writeHead(302, { Location: "/article" });
      return response.end();
    case "/redirect-to-metadata":
      response.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
      return response.end();
    case "/redirect-to-internal-name":
      response.writeHead(301, { Location: "http://internal.test/admin" });
      return response.end();
    case "/redirect-loop":
      response.writeHead(302, { Location: "/redirect-loop" });
      return response.end();
    case "/missing":
      response.writeHead(404);
      return response.end();
    case "/paywall":
      response.writeHead(403);
      return response.end();
    case "/busy":
      response.writeHead(503);
      return response.end();
    case "/pdf":
      response.writeHead(200, { "Content-Type": "application/pdf" });
      return response.end("%PDF-1.7");
    case "/image":
      response.writeHead(200, { "Content-Type": "image/png" });
      return response.end("not really a png");
    case "/empty": {
      html("<html><body><div id=app></div><script>app()</script></body></html>");
      return;
    }
    case "/huge-declared": {
      html(ARTICLE.repeat(40));
      return;
    }
    case "/huge-streamed": {
      response.writeHead(200, { "Content-Type": "text/html" });
      for (let i = 0; i < 40; i++) response.write(ARTICLE);
      return response.end();
    }
    case "/papers/sleep-habits.pdf": {
      response.writeHead(200, { "Content-Type": "application/pdf" });
      return response.end(fixture("with-text.pdf"));
    }
    case "/download/report.pdf": {
      response.writeHead(200, { "Content-Type": "application/octet-stream" });
      return response.end(fixture("with-text.pdf"));
    }
    case "/scanned.pdf": {
      response.writeHead(200, { "Content-Type": "application/pdf" });
      return response.end(fixture("no-text.pdf"));
    }
    case "/broken.pdf": {
      response.writeHead(200, { "Content-Type": "application/pdf" });
      return response.end("%PDF-1.7 this is not really a PDF");
    }
    case "/oembed": {
      const video = new URL(path, "http://x").searchParams.get("url") ?? "";
      if (video.includes("dQw4w9WgXcQ")) {
        response.writeHead(200, { "Content-Type": "application/json" });
        return response.end(fixture("youtube-oembed.json"));
      }
      response.writeHead(video.includes("PRIVATEvid0") ? 401 : 404);
      return response.end();
    }
    case "/hang":
      return; // Never answers.
    default:
      response.writeHead(500);
      return response.end();
  }
}

describe("content fetcher", () => {
  let server: Server;
  let port: number;
  let base: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://x");
      handle(url.pathname === "/oembed" ? `/oembed${url.search}` : url.pathname, response);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
    base = `http://article.test:${String(port)}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  /**
   * The real fetcher, except that article.test resolves to the local server and
   * that one loopback address is allowed. Every other rule is the production one.
   */
  function testFetcher(limits = {}) {
    return createHttpFetcher({
      resolve: (hostname) =>
        Promise.resolve(
          hostname === "article.test"
            ? [{ address: "127.0.0.1", family: 4 }]
            : hostname === "internal.test"
              ? [{ address: "10.0.0.5", family: 4 }]
              : hostname === "mixed.test"
                ? [
                    { address: "93.184.216.34", family: 4 },
                    { address: "127.0.0.1", family: 4 },
                  ]
                : Promise.reject(Object.assign(new Error("not found"), { code: "ENOTFOUND" }))
        ),
      isAllowedAddress: (address) => address === "127.0.0.1" || isPublicAddress(address),
      extraPorts: [port],
      oembedEndpoint: `http://article.test:${String(port)}/oembed`,
      limits,
    });
  }

  it("reads an article's title and paragraphs, without navigation or footer", async () => {
    const result = await testFetcher().fetch(`${base}/article`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.content.title).toMatch(/Sleep better/);
    // The heading and the two paragraphs, each its own block.
    expect(result.content.text.split("\n\n")).toHaveLength(3);
    expect(result.content.text.startsWith("Sleep better tonight\n\n")).toBe(true);
    expect(result.content.text).toContain("Café au lait");
    expect(result.content.text).not.toContain("Subscribe");
    expect(result.content.finalUrl).toBe(`${base}/article`);
  });

  it("decodes the declared character set", async () => {
    const result = await testFetcher().fetch(`${base}/latin1`);
    expect(result.ok && result.content.text).toContain("Café au lait");
  });

  it("follows a redirect to a public page", async () => {
    const result = await testFetcher().fetch(`${base}/redirect-to-article`);
    expect(result.ok && result.content.finalUrl).toBe(`${base}/article`);
  });

  describe("refuses, without connecting,", () => {
    it.each([
      ["a private address", "http://10.0.0.1/"],
      ["loopback", "http://127.0.0.1/"],
      ["IPv6 loopback", "http://[::1]/"],
      ["an IPv4-mapped loopback", "http://[::ffff:127.0.0.1]/"],
      ["cloud metadata", "http://169.254.169.254/latest/meta-data/"],
      ["a name resolving to a private address", "http://internal.test/"],
      ["a name resolving to any private address", "http://mixed.test/"],
      ["another scheme", "file:///etc/passwd"],
      ["a non-default port", "http://example.com:8080/"],
      ["credentials in the URL", "http://user:pass@example.com/"],
    ])("%s", async (_case, url) => {
      // The production fetcher: nothing here may reach the network.
      const result = await createHttpFetcher({
        resolve: (hostname) =>
          Promise.resolve(
            hostname === "internal.test"
              ? [{ address: "10.0.0.5", family: 4 }]
              : [
                  { address: "93.184.216.34", family: 4 },
                  { address: "127.0.0.1", family: 4 },
                ]
          ),
      }).fetch(url);
      expect(result).toEqual({ ok: false, reason: "content_unsupported" });
    });
  });

  it("refuses a redirect to a private address or to a name that resolves to one", async () => {
    expect(await testFetcher().fetch(`${base}/redirect-to-metadata`)).toEqual({
      ok: false,
      reason: "content_unsupported",
    });
    expect(await testFetcher().fetch(`${base}/redirect-to-internal-name`)).toEqual({
      ok: false,
      reason: "content_unsupported",
    });
  });

  it("stops after a few redirects", async () => {
    expect(await testFetcher().fetch(`${base}/redirect-loop`)).toEqual({
      ok: false,
      reason: "content_unsupported",
    });
  });

  it("enforces the size limit, declared or streamed", async () => {
    const small = { maxBytes: 20_000 };
    expect(await testFetcher(small).fetch(`${base}/huge-declared`)).toEqual({
      ok: false,
      reason: "content_too_large",
    });
    expect(await testFetcher(small).fetch(`${base}/huge-streamed`)).toEqual({
      ok: false,
      reason: "content_too_large",
    });
  });

  it("gives up after the time limit", async () => {
    expect(await testFetcher({ timeoutMs: 300 }).fetch(`${base}/hang`)).toEqual({
      ok: false,
      reason: "content_timeout",
    });
  });

  it.each([
    ["/missing", "content_not_found"],
    ["/paywall", "content_blocked"],
    ["/busy", "content_timeout"],
    ["/pdf", "content_no_text"],
    ["/image", "content_unsupported"],
    ["/empty", "content_no_text"],
  ])("maps %s to %s", async (path, reason) => {
    expect(await testFetcher().fetch(`${base}${path}`)).toEqual({ ok: false, reason });
  });

  it("reads a PDF's text and its own title", async () => {
    const result = await testFetcher().fetch(`${base}/papers/sleep-habits.pdf`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.content.kind).toBe("pdf");
    expect(result.content.title).toBe("Sleep habits that work");
    expect(result.content.text).toContain(
      "Sleeping in a cool, dark room helps most adults fall asleep faster."
    );
    expect(result.content.text).toContain("Bright morning light");
  });

  it("recognises a PDF served as a download by its .pdf address", async () => {
    const result = await testFetcher().fetch(`${base}/download/report.pdf`);
    expect(result.ok && result.content.kind).toBe("pdf");
  });

  it("reports a PDF with no text layer, or an unreadable one, as having no text", async () => {
    expect(await testFetcher().fetch(`${base}/scanned.pdf`)).toEqual({
      ok: false,
      reason: "content_no_text",
    });
    expect(await testFetcher().fetch(`${base}/broken.pdf`)).toEqual({
      ok: false,
      reason: "content_no_text",
    });
  });

  it("enforces the PDF size limit", async () => {
    expect(
      await testFetcher({ pdfMaxBytes: 500 }).fetch(`${base}/papers/sleep-habits.pdf`)
    ).toEqual({ ok: false, reason: "content_too_large" });
  });

  it("gets a video's title and channel from oEmbed (recorded response)", async () => {
    expect(await testFetcher().videoInfo("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      ok: true,
      title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
      channel: "Rick Astley",
    });
    expect(await testFetcher().videoInfo("https://www.youtube.com/watch?v=AAAAAAAAAAA")).toEqual({
      ok: false,
      reason: "content_not_found",
    });
    expect(await testFetcher().videoInfo("https://www.youtube.com/watch?v=PRIVATEvid0")).toEqual({
      ok: false,
      reason: "content_blocked",
    });
  });

  it("reports an unknown host as not found", async () => {
    expect(await testFetcher().fetch("http://no-such-host.test/")).toEqual({
      ok: false,
      reason: "content_not_found",
    });
  });
});

describe("address policy", () => {
  it.each([
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "127.0.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "2002:a00:1::",
    "ff02::1",
    "not an address",
  ])("blocks %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])(
    "allows %s",
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    }
  );
});

describe("readable text", () => {
  it("keeps paragraphs and drops page chrome", () => {
    const { title, text } = readableText(ARTICLE);
    expect(title).toMatch(/Sleep better/);
    expect(text).not.toContain("Home");
    expect(text.split("\n\n").every((p) => p.length > 0)).toBe(true);
  });
});
