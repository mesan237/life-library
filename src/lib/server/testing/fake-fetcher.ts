import type { ContentFetcher, FetchFailure, FetchResult } from "../fetcher";

export type FakeFetcher = ContentFetcher & {
  /** Queues the next results, in order: page content, or a reason it could not be read. */
  script(...results: Array<{ title?: string | null; text: string } | FetchFailure>): void;
  /** Every URL fetched, oldest first. */
  urls: string[];
};

/** A scripted content fetcher; a fetch with nothing scripted fails the test. */
export function createFakeFetcher(): FakeFetcher {
  const queue: FetchResult[] = [];
  const urls: string[] = [];
  return {
    urls,
    script(...results) {
      for (const result of results) {
        queue.push(
          typeof result === "string"
            ? { ok: false, reason: result }
            : {
                ok: true,
                content: { title: result.title ?? null, text: result.text, finalUrl: "" },
              }
        );
      }
    },
    fetch(url) {
      urls.push(url);
      const next = queue.shift();
      if (!next) throw new Error("fake fetcher: no result scripted");
      return Promise.resolve(
        next.ok ? { ...next, content: { ...next.content, finalUrl: url } } : next
      );
    },
  };
}
