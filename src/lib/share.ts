// What another app shared through the Android share target (ticket 20), turned
// into what goes in the Capture box. Apps fill the three fields differently:
// some put the link in `url`, many put "Article title https://…" in `text`.

const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;
/** Punctuation that ends a sentence rather than a link. */
const TRAILING = /[.,;:!?)\]}'"»]+$/;

export type SharedContent = { title: string; text: string; url: string };

/** Reads the share target's query parameters; null when nothing was shared. */
export function readShare(params: Pick<URLSearchParams, "get">): SharedContent | null {
  const shared = {
    title: params.get("title") ?? "",
    text: params.get("text") ?? "",
    url: params.get("url") ?? "",
  };
  return shared.title.trim() || shared.text.trim() || shared.url.trim() ? shared : null;
}

/**
 * The Capture box's content for a share: the link when one link was shared
 * (so it becomes a URL Capture), otherwise the shared text (or title).
 */
export function captureTextFromShare({ title, text, url }: SharedContent): string {
  if (url.trim()) return url.trim();
  const links = [...text.matchAll(URL_PATTERN)].map(([link]) => link.replace(TRAILING, ""));
  // Exactly one link: what was shared is that page, with its title around it.
  // Several links: it is a piece of text that cites them; keep it whole.
  if (new Set(links).size === 1 && links[0]) return links[0];
  return text.trim() || title.trim();
}
