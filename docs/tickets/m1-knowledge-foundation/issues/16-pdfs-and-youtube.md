# 16: PDFs and YouTube

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 19–21; P5; [UX spec](../../../UX_SPEC.md) §3.3.

## What to build

A user can capture a PDF link and get Discoveries from it like an article. A YouTube link saves the video's title and channel; if the user pastes the transcript, Discoveries are extracted from it.

## Acceptance criteria

- [x] The content fetcher reads PDFs with unpdf; a PDF with no text layer returns `content_no_text`.
- [x] YouTube URLs (including short and mobile forms) get title and channel from the oEmbed endpoint; captions are never fetched.
- [x] The Capture screen shows the "Transcript (optional)" field for YouTube links; the transcript is stored on the Capture.
- [x] With a transcript, extraction runs on it; without one, the run is *skipped* with `content_unsupported` and the Source offers "Paste transcript".
- [x] Tests use local PDF fixtures (with and without text) and a faked oEmbed response.

## Comments

**2026-12-10, implementation notes**

- **PDFs:** the content fetcher reads a response as a PDF when its type is `application/pdf`, or `application/octet-stream` with a `.pdf` path. It uses `unpdf` 3.0.0 (new dependency) with its own 20 MB limit and at most 500 pages, keeping page breaks as paragraph breaks. The title comes from the PDF's own metadata, else the file name. A PDF with no text layer (a scan) or one that cannot be parsed gives `content_no_text`. The research said unpdf needs Node 24+; 3.0.0 declares no engine and was tested working on Node 22.20, corrected in `docs/research/frontend-pwa-extraction.md`.
- **YouTube** (`src/lib/youtube.ts`, also used in the browser): `watch?v=`, `youtu.be/`, `m.`/`music.` hosts, `/shorts/`, `/embed/` and `/live/` links are recognised, and URL normalisation turns all of them into `https://www.youtube.com/watch?v=ID`, so every form is one Source (timestamps and share parameters dropped). The extraction run asks YouTube's official oEmbed endpoint for the title and channel (stored as the Source name, unless the user renamed it, and as the new `sources.author`), through the same SSRF-protected agent. The video page and captions are never fetched (P5). oEmbed 404/400 → `content_not_found`; 401/403 (private, or embedding off) → `content_blocked`. The response shape was confirmed live on 2026-12-10 and is recorded in `fetcher/fixtures/youtube-oembed.json`.
- **Transcript:** the Capture screen shows "Transcript (optional)" when the text box holds a YouTube link; without JavaScript it is always shown. It is stored verbatim on the Capture, up to 500,000 characters (content is cut to 60,000 tokens for extraction anyway). With a transcript the run extracts from it, telling the model it is a video transcript and giving it the title and channel. Without one the run is skipped with `content_unsupported`, and the Source page shows "Paste the transcript to get Discoveries from this video." with a transcript form.
- **A transcript pasted later** (from the Source page, or by capturing the same video again with a transcript) creates a new Capture of the video and a new extraction run, since a Capture is never modified. This is the one case where capturing a URL a second time starts a run: P18's "nothing runs" is about avoiding duplicates, and a transcript is new content the user explicitly asks to be read.
- **Extraction** tells the model whether it reads a web page, a PDF document or a video transcript.
- **Fetch deadline raised from 15 s to 30 s.** In the end-to-end run, a 2.2 MB arXiv PDF downloaded in 4.5 s at one moment and 13 to 17 s at others on the same connection, so 15 s was too tight for PDFs. The deadline still covers the whole fetch, redirects and body included, and `content_timeout` is still retried.
- **Diagnostics:** the fetcher now logs why a fetch gave up (`fetcher.deadline_reached`, or `fetcher.request_failed` with the error's category and code, never the URL), and extraction logs `extraction.started` and `extraction.content_read` (kind and character count, never content).
- **Tests:** PDF fixtures written by hand (`fetcher/fixtures/with-text.pdf` with a title and four lines of text, `no-text.pdf` with only a drawn shape), served from the local test server: text and title read, a `.pdf` download recognised, no text layer and an unparseable file giving `content_no_text`, and the PDF size limit. oEmbed against the recorded response (title and channel), 404 and 401. Link recognition for 8 forms and 4 non-videos. Extraction: a video without a transcript (only oEmbed asked, Source named with its channel, skipped `content_unsupported`), with one (extracted, prompt says transcript), a transcript pasted for a video captured before (new run), an over-long transcript, and a PDF.
- **Verified end to end** on the production build with `fake:echo`: the Capture screen offers the transcript field; two YouTube link forms led to one Source; a real arXiv PDF (2.2 MB, 15 pages) was read (39,619 characters) and gave 3 stand-in Discoveries, whose processing steps then ran; a video without a transcript, once oEmbed answered, was skipped with `content_unsupported`. Not checked: a pasted transcript end to end (covered by tests), the transcript field appearing in a real browser, or a real model. YouTube timed out several times from this machine's network, so oEmbed's live check went through the web-fetch agent.
