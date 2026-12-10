// Recognising YouTube links (P5). Safe to import in the browser: the Capture
// screen uses it to show the transcript field.

const ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * The video id of a YouTube link, in any of its common forms (watch?v=,
 * youtu.be/, m. and music. hosts, /shorts/, /embed/, /live/), or null.
 */
export function youtubeVideoId(input: string): string | null {
  let value = input.trim();
  if (/^(www\.|m\.)?youtu(\.be|be\.com)\//i.test(value)) value = `https://${value}`;
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [first, second] = url.pathname.split("/").slice(1);
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "shorts" || first === "embed" || first === "live" || first === "v")
      id = second ?? null;
  }
  return id && ID.test(id) ? id : null;
}

/** The canonical link for a YouTube video: one form, so every variant is the same Source. */
export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}
