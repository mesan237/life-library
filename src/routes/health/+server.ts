// Fly's health check (ticket 23). The server hook starts the app before any
// route runs, so this fails while the app can't reach its database; each
// request retries the start. It reads no data.
export function GET() {
  return new Response("ok", { headers: { "Cache-Control": "no-store" } });
}
