# 16: PDFs and YouTube

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 19–21; P5; [UX spec](../../../UX_SPEC.md) §3.3.

## What to build

A user can capture a PDF link and get Discoveries from it like an article. A YouTube link saves the video's title and channel; if the user pastes the transcript, Discoveries are extracted from it.

## Acceptance criteria

- [ ] The content fetcher reads PDFs with unpdf; a PDF with no text layer returns `content_no_text`.
- [ ] YouTube URLs (including short and mobile forms) get title and channel from the oEmbed endpoint; captions are never fetched.
- [ ] The Capture screen shows the "Transcript (optional)" field for YouTube links; the transcript is stored on the Capture.
- [ ] With a transcript, extraction runs on it; without one, the run is *skipped* with `content_unsupported` and the Source offers "Paste transcript".
- [ ] Tests use local PDF fixtures (with and without text) and a faked oEmbed response.
