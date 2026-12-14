// Retrieval module: the worker's embedding endpoint (M3 ticket 02; P56). The web
// app sends a search's words here to get their embedding, so only the worker
// holds the model. It listens on the private network only, needs the shared
// secret, accepts at most 16 texts of 2,000 characters, and logs counts only.
import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { log } from "../log";
import { EMBED_LIMITS, type EmbedKind, type Embedder } from "./embedder";

/** Largest request body accepted: 16 texts of 2,000 characters, as JSON, with room for escapes. */
const MAX_BODY_BYTES = 256 * 1024;

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The texts and kind of a valid request, or null. */
export function readEmbedRequest(body: unknown): { texts: string[]; kind: EmbedKind } | null {
  if (typeof body !== "object" || body === null) return null;
  const { texts, kind } = body as { texts?: unknown; kind?: unknown };
  if (kind !== "query" && kind !== "passage") return null;
  if (!Array.isArray(texts) || texts.length === 0 || texts.length > EMBED_LIMITS.texts) return null;
  if (!texts.every((text) => typeof text === "string" && text.length <= EMBED_LIMITS.characters))
    return null;
  return { texts: texts as string[], kind };
}

/**
 * Starts the endpoint. `host` is the worker's private-network address on Fly
 * (`fly-local-6pn`), or 127.0.0.1 elsewhere.
 */
export function startEmbeddingEndpoint({
  embedder,
  secret,
  host,
  port,
}: {
  embedder: Embedder;
  secret: string;
  host: string;
  port: number;
}): Promise<Server> {
  const server = createServer((request, response) => {
    const reply = (status: number, body?: unknown) => {
      response.writeHead(status, body ? { "content-type": "application/json" } : {});
      response.end(body ? JSON.stringify(body) : undefined);
    };
    void (async () => {
      if (request.method !== "POST" || request.url !== "/embed") {
        reply(404);
        return;
      }
      const given = request.headers["x-embeddings-secret"];
      if (typeof given !== "string" || !sameSecret(given, secret)) {
        reply(401);
        return;
      }
      const text = await readBody(request);
      if (text === null) {
        reply(413);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        reply(400);
        return;
      }
      const embedRequest = readEmbedRequest(parsed);
      if (!embedRequest) {
        reply(400);
        return;
      }
      const started = performance.now();
      const vectors = await embedder.embed(embedRequest.texts, embedRequest.kind);
      log.info("retrieval.endpoint_embedded", {
        texts: embedRequest.texts.length,
        ms: Math.round(performance.now() - started),
      });
      reply(200, { vectors });
    })().catch((error: unknown) => {
      log.error("retrieval.endpoint_failed", {
        category: error instanceof Error ? error.name : "unknown",
      });
      if (!response.headersSent) reply(500);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      log.info("retrieval.endpoint_listening", { port });
      resolve(server);
    });
  });
}
