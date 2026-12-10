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
import { extractText, getDocumentProxy, getMeta } from "unpdf";
import { Agent, fetch as undiciFetch, type Dispatcher } from "undici";
import { log } from "../log";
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
  /** What was read: a web page or a PDF. */
  kind: "article" | "pdf";
  /** The page's title, when it has one. */
  title: string | null;
  /** Readable text, paragraphs separated by blank lines. */
  text: string;
  /** Where the content was finally read from, after redirects. */
  finalUrl: string;
};

export type FetchResult =
  { ok: true; content: FetchedContent } | { ok: false; reason: FetchFailure };

/** A YouTube video's title and channel, from its oEmbed data (P5). */
export type VideoInfoResult =
  { ok: true; title: string; channel: string | null } | { ok: false; reason: FetchFailure };

export type ContentFetcher = {
  fetch(url: string): Promise<FetchResult>;
  /**
   * The title and channel of a YouTube video, from YouTube's official oEmbed
   * endpoint. Captions and the video page are never fetched (P5).
   */
  videoInfo(watchUrl: string): Promise<VideoInfoResult>;
};

export const FETCH_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  /** PDFs are often larger than pages. */
  pdfMaxBytes: 20 * 1024 * 1024,
  /** Pages read from a PDF; a longer one is cut (and later capped at 60,000 tokens anyway). */
  maxPdfPages: 500,
  /** For the whole fetch, redirects and body included: PDFs of a few MB on a slow host need it. */
  timeoutMs: 30_000,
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
    /** YouTube's oEmbed endpoint; tests point it at a local server. */
    oembedEndpoint?: string;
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

  /** The whole body, or null once it passes `max` bytes. */
  async function readBytes(
    body: AsyncIterable<Uint8Array> | null,
    max: number
  ): Promise<Uint8Array | null> {
    if (!body) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of body) {
      size += chunk.byteLength;
      if (size > max) return null;
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  /** A PDF's text, page by page, and its own title or else its file name. */
  async function readPdf(
    bytes: Uint8Array,
    url: URL
  ): Promise<{ title: string | null; text: string } | null> {
    try {
      const pdf = await getDocumentProxy(bytes);
      const pages = Math.min(pdf.numPages, limits.maxPdfPages);
      const { text } = await extractText(pdf, { mergePages: false });
      const meta = await getMeta(pdf).catch(() => null);
      const info = meta?.info as { Title?: unknown } | undefined;
      const metaTitle = typeof info?.Title === "string" ? info.Title.trim() : "";
      const fileName = decodeURIComponent(url.pathname.split("/").at(-1) ?? "").replace(
        /\.pdf$/i,
        ""
      );
      const body = text
        .slice(0, pages)
        .map((page) => page.replace(/[ \t]+/g, " ").trim())
        .filter(Boolean)
        .join("\n\n");
      return {
        title: metaTitle !== "" ? metaTitle : fileName !== "" ? fileName : null,
        text: body,
      };
    } catch {
      return null; // Not a readable PDF.
    }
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
      const isHtml = /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType);
      const isPdf =
        /^application\/pdf\b/i.test(contentType) ||
        (/^(application\/octet-stream|binary\/octet-stream)\b/i.test(contentType) &&
          /\.pdf$/i.test(url.pathname));
      if (!isHtml && !isPdf) {
        await response.body?.cancel();
        return { ok: false, reason: "content_unsupported" };
      }
      const max = isPdf ? limits.pdfMaxBytes : limits.maxBytes;
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > max) {
        await response.body?.cancel();
        return { ok: false, reason: "content_too_large" };
      }
      const bytes = await readBytes(response.body, max);
      if (bytes === null) return { ok: false, reason: "content_too_large" };

      if (isPdf) {
        const pdf = await readPdf(bytes, url);
        // A scanned PDF has pages but no text layer (OCR is out of scope).
        if (!pdf || pdf.text.length < limits.minTextLength)
          return { ok: false, reason: "content_no_text" };
        return { ok: true, content: { kind: "pdf", ...pdf, finalUrl: url.href } };
      }
      const { title, text } = readableText(new TextDecoder(charsetOf(contentType)).decode(bytes));
      if (text.length < limits.minTextLength) return { ok: false, reason: "content_no_text" };
      return { ok: true, content: { kind: "article", title, text, finalUrl: url.href } };
    }
    return { ok: false, reason: "content_unsupported" }; // Too many redirects.
  }

  return {
    async fetch(start) {
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        return await attempt(start, signal);
      } catch (error) {
        if (signal.aborted) {
          log.warn("fetcher.deadline_reached", { timeoutMs: limits.timeoutMs });
          return { ok: false, reason: "content_timeout" };
        }
        const cause = causeOf(error);
        if (cause instanceof RefusedAddress) return { ok: false, reason: "content_unsupported" };
        const code = (cause as NodeJS.ErrnoException | null)?.code;
        if (code === "ENOTFOUND") return { ok: false, reason: "content_not_found" };
        // Connection resets, DNS timeouts and the like may pass. Logged by kind, never the URL.
        log.warn("fetcher.request_failed", {
          category: cause instanceof Error ? cause.name : "unknown",
          code: code ?? null,
        });
        return { ok: false, reason: "content_timeout" };
      }
    },

    async videoInfo(watchUrl) {
      const endpoint = new URL(options.oembedEndpoint ?? "https://www.youtube.com/oembed");
      endpoint.searchParams.set("url", watchUrl);
      endpoint.searchParams.set("format", "json");
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        const response = await undiciFetch(endpoint, {
          dispatcher: agent,
          signal,
          headers: { "User-Agent": "LifeLibrary/1.0", Accept: "application/json" },
        });
        // 404: no such video; 401/403: private, or embedding turned off.
        if (response.status === 404 || response.status === 400)
          return { ok: false, reason: "content_not_found" };
        if (response.status === 401 || response.status === 403)
          return { ok: false, reason: "content_blocked" };
        if (!response.ok) return { ok: false, reason: "content_timeout" };
        const body = (await response.json()) as { title?: unknown; author_name?: unknown };
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) return { ok: false, reason: "content_not_found" };
        const channel = typeof body.author_name === "string" ? body.author_name.trim() : "";
        return { ok: true, title, channel: channel !== "" ? channel : null };
      } catch {
        return { ok: false, reason: "content_timeout" };
      }
    },
  };
}
