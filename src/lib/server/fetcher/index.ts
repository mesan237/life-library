// Content fetcher port (M1 spec, "Ports to the outside world"): given a URL the
// user captured, returns its readable text and title, or a typed reason it
// could not. The production adapter protects against SSRF: it connects only to
// public addresses (checked at connection time, so every redirect and any DNS
// rebinding are covered), follows at most a few redirects, and enforces size
// and time limits.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { Agent, fetch as undiciFetch, type Dispatcher } from "undici";
import { isPublicAddress } from "./addresses";

export { isPublicAddress } from "./addresses";

/** Why content could not be read (AI spec §4). `content_timeout` is the only transient one. */
export type FetchFailure =
  | "content_not_found"
  | "content_blocked"
  | "content_unsupported"
  | "content_too_large"
  | "content_no_text"
  | "content_timeout";

export type FetchedContent = {
  /** The page's title, when it has one. */
  title: string | null;
  /** Readable text, paragraphs separated by blank lines. */
  text: string;
  /** Where the content was finally read from, after redirects. */
  finalUrl: string;
};

export type FetchResult =
  { ok: true; content: FetchedContent } | { ok: false; reason: FetchFailure };

export type ContentFetcher = { fetch(url: string): Promise<FetchResult> };

export const FETCH_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  timeoutMs: 15_000,
  maxRedirects: 5,
  /** Less readable text than this means the page has nothing to extract (a login wall, an app shell). */
  minTextLength: 200,
} as const;

/** Raised from the connection's DNS lookup when an address is not allowed. */
class RefusedAddress extends Error {}

type Resolve = (hostname: string) => Promise<LookupAddress[]>;

const systemResolve: Resolve = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error) reject(error);
      else resolve(addresses);
    });
  });

/**
 * A URL the fetcher will try at all: http(s), with a host and no credentials,
 * on the default port (or one of `ports`, which only tests use).
 */
function isAllowedUrl(url: URL, ports: readonly string[]): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "") return false;
  if (url.port !== "" && !ports.includes(url.port)) return false;
  return url.hostname !== "";
}

/** The page text Readability finds, as paragraphs. */
export function readableText(html: string): { title: string | null; text: string } {
  const { document } = parseHTML(html);
  const pageTitle = document.querySelector("title")?.textContent.trim() ?? "";
  const article = new Readability(document, { charThreshold: 200 }).parse();
  const content = article?.content ?? "";
  const { document: articleDocument } = parseHTML(
    `<!doctype html><html><body>${content}</body></html>`
  );
  const blocks = articleDocument.querySelectorAll(
    "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, td"
  );
  const paragraphs: string[] = [];
  for (const block of blocks) {
    // Skip containers whose text is already counted through a nested block.
    if (block.querySelector("p, li, blockquote, pre")) continue;
    const text = block.textContent.replace(/\s+/g, " ").trim();
    if (text) paragraphs.push(text);
  }
  const text =
    paragraphs.length > 0
      ? paragraphs.join("\n\n")
      : (article?.textContent ?? "").replace(/\s+/g, " ").trim();
  const articleTitle = article?.title?.trim() ?? "";
  const title = articleTitle !== "" ? articleTitle : pageTitle;
  return { title: title !== "" ? title : null, text };
}

function charsetOf(contentType: string): string {
  const match = /charset\s*=\s*"?([\w-]+)"?/i.exec(contentType);
  const label = match?.[1]?.toLowerCase() ?? "utf-8";
  try {
    new TextDecoder(label);
    return label;
  } catch {
    return "utf-8";
  }
}

/**
 * The production adapter. `resolve` and `isAllowedAddress` are injectable for
 * tests; production uses the system resolver and public addresses only.
 */
export function createHttpFetcher(
  options: {
    resolve?: Resolve;
    isAllowedAddress?: (address: string) => boolean;
    limits?: Partial<typeof FETCH_LIMITS>;
    /** Extra ports to allow besides the default ones; for tests against a local server. */
    extraPorts?: number[];
  } = {}
): ContentFetcher {
  const resolve = options.resolve ?? systemResolve;
  const isAllowed = options.isAllowedAddress ?? isPublicAddress;
  const limits = { ...FETCH_LIMITS, ...options.limits };
  const ports = (options.extraPorts ?? []).map(String);

  // Every connection, including each redirect, resolves its host here: an address
  // that is not allowed fails the connection before any byte is sent.
  const agent: Dispatcher = new Agent({
    connect: {
      lookup(hostname, options, callback) {
        // Node asks with `all: true` (to try several addresses) and then expects an array.
        const answer = callback;
        resolve(hostname).then(
          (addresses) => {
            const allowed = addresses.filter((entry) => isAllowed(entry.address));
            const first = allowed[0];
            // Every address must be allowed, or the connection could pick a private one.
            if (!first || allowed.length !== addresses.length) {
              answer(new RefusedAddress(`refused address for ${hostname}`), "", 4);
              return;
            }
            if ((options as { all?: boolean }).all) answer(null, allowed);
            else answer(null, first.address, first.family);
          },
          (error: unknown) => {
            answer(error as NodeJS.ErrnoException, "", 4);
          }
        );
      },
    },
  });

  async function readBody(
    body: AsyncIterable<Uint8Array> | null,
    contentType: string
  ): Promise<string | null> {
    if (!body) return "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of body) {
      size += chunk.byteLength;
      if (size > limits.maxBytes) return null;
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder(charsetOf(contentType)).decode(bytes);
  }

  function causeOf(error: unknown): unknown {
    let current = error;
    for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
      if (current instanceof RefusedAddress) return current;
      const code = (current as NodeJS.ErrnoException).code;
      if (code === "ENOTFOUND" || code === "EAI_AGAIN") return current;
      current = current.cause;
    }
    return error;
  }

  async function attempt(start: string, signal: AbortSignal): Promise<FetchResult> {
    let url: URL;
    try {
      url = new URL(start);
    } catch {
      return { ok: false, reason: "content_unsupported" };
    }
    for (let hop = 0; hop <= limits.maxRedirects; hop++) {
      if (!isAllowedUrl(url, ports)) return { ok: false, reason: "content_unsupported" };
      // A literal IP address is not looked up, so it is checked here.
      const literal = url.hostname.replace(/^\[|\]$/g, "");
      if (isIP(literal) && !isAllowed(literal)) return { ok: false, reason: "content_unsupported" };

      const response = await undiciFetch(url, {
        dispatcher: agent,
        redirect: "manual",
        signal,
        headers: {
          "User-Agent": "LifeLibrary/1.0 (+reads pages its users save)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        },
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) return { ok: false, reason: "content_unsupported" };
        url = new URL(location, url);
        continue;
      }
      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel();
        return { ok: false, reason: "content_not_found" };
      }
      if ([401, 402, 403, 451].includes(response.status)) {
        await response.body?.cancel();
        return { ok: false, reason: "content_blocked" };
      }
      if (!response.ok) {
        await response.body?.cancel();
        // Rate limits and server errors may pass: retried like a timeout.
        return {
          ok: false,
          reason:
            response.status === 429 || response.status >= 500
              ? "content_timeout"
              : "content_unsupported",
        };
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
        await response.body?.cancel();
        return { ok: false, reason: "content_unsupported" };
      }
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > limits.maxBytes) {
        await response.body?.cancel();
        return { ok: false, reason: "content_too_large" };
      }
      const html = await readBody(response.body, contentType);
      if (html === null) return { ok: false, reason: "content_too_large" };

      const { title, text } = readableText(html);
      if (text.length < limits.minTextLength) return { ok: false, reason: "content_no_text" };
      return { ok: true, content: { title, text, finalUrl: url.href } };
    }
    return { ok: false, reason: "content_unsupported" }; // Too many redirects.
  }

  return {
    async fetch(start) {
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        return await attempt(start, signal);
      } catch (error) {
        if (signal.aborted) return { ok: false, reason: "content_timeout" };
        const cause = causeOf(error);
        if (cause instanceof RefusedAddress) return { ok: false, reason: "content_unsupported" };
        const code = (cause as NodeJS.ErrnoException | null)?.code;
        if (code === "ENOTFOUND") return { ok: false, reason: "content_not_found" };
        // Connection resets, DNS timeouts and the like may pass.
        return { ok: false, reason: "content_timeout" };
      }
    },
  };
}
