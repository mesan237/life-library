import type { ContentFetcher, FetchFailure, FetchResult, VideoInfoResult } from "../fetcher";

type ScriptedPage =
  { title?: string | null; text: string; kind?: "article" | "pdf" } | FetchFailure;

export type FakeFetcher = ContentFetcher & {
  /** Queues the next page results, in order: content, or a reason it could not be read. */
  script(...results: ScriptedPage[]): void;
  /** Queues the next video-info results: title and channel, or a reason. */
  scriptVideo(...results: Array<{ title: string; channel?: string | null } | FetchFailure>): void;
  /** Every URL fetched or asked about, oldest first. */
  urls: string[];
};

/** A scripted content fetcher; a call with nothing scripted fails the test. */
export function createFakeFetcher(): FakeFetcher {
  const pages: FetchResult[] = [];
  const videos: VideoInfoResult[] = [];
  const urls: string[] = [];
  return {
    urls,
    script(...results) {
      for (const result of results) {
        pages.push(
          typeof result === "string"
            ? { ok: false, reason: result }
            : {
                ok: true,
                content: {
                  kind: result.kind ?? "article",
                  title: result.title ?? null,
                  text: result.text,
                  finalUrl: "",
                },
              }
        );
      }
    },
    scriptVideo(...results) {
      for (const result of results) {
        videos.push(
          typeof result === "string"
            ? { ok: false, reason: result }
            : { ok: true, title: result.title, channel: result.channel ?? null }
        );
      }
    },
    fetch(url) {
      urls.push(url);
      const next = pages.shift();
      if (!next) throw new Error("fake fetcher: no page scripted");
      return Promise.resolve(
        next.ok ? { ...next, content: { ...next.content, finalUrl: url } } : next
      );
    },
    videoInfo(url) {
      urls.push(url);
      const next = videos.shift();
      if (!next) throw new Error("fake fetcher: no video info scripted");
      return Promise.resolve(next);
    },
  };
}
