// Retrieval module: Discovery embeddings (M3 ticket 01; P53, P57, P62). One per
// Discovery, from its text and Summary, recomputed when that text changes.
// Reads Discoveries only through Library's public operations.
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { getSettings } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { discoveryEmbeddings, embeddingSweep } from "../db/schema";
import { embeddingInputs, type EmbeddingInput } from "../library";
import { log } from "../log";
import { EMBED_LIMITS, type Embedder } from "./embedder";

export type EmbeddingDependencies = { db: Database; clock: Clock; embedder: Embedder };

/** Discoveries checked per sweep run, and the most it embeds (spec, "Embeddings"). */
export const SWEEP_LIMITS = { page: 500, embed: 50 } as const;

/** What the model reads: the Discovery's text, then its Summary (P57; Notes are left out). */
export function embeddingText({ text, summary }: Pick<EmbeddingInput, "text" | "summary">): string {
  return summary ? `${text}\n\n${summary}` : text;
}

/** True for Postgres error 23503, through the wrappers' `cause` chain. */
function isForeignKeyViolation(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause)
    if ((current as { code?: unknown }).code === "23503") return true;
  return false;
}

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** The Discoveries among `inputs` whose embedding is missing or was made from another text or model. */
async function staleAmong(
  { db, embedder }: Pick<EmbeddingDependencies, "db" | "embedder">,
  inputs: EmbeddingInput[]
): Promise<Array<EmbeddingInput & { hash: string }>> {
  if (inputs.length === 0) return [];
  const stored = new Map(
    (
      await db
        .select({
          discoveryId: discoveryEmbeddings.discoveryId,
          textHash: discoveryEmbeddings.textHash,
          model: discoveryEmbeddings.model,
        })
        .from(discoveryEmbeddings)
        .where(
          inArray(
            discoveryEmbeddings.discoveryId,
            inputs.map((input) => input.id)
          )
        )
    ).map((row) => [row.discoveryId, row])
  );
  return inputs
    .map((input) => ({ ...input, hash: hashOf(embeddingText(input)) }))
    .filter((input) => {
      const current = stored.get(input.id);
      return current?.textHash !== input.hash || current.model !== embedder.model;
    });
}

/**
 * Embeds the given Discoveries and saves the vectors. Skips accounts scheduled
 * for deletion, as M1 steps do; AI being off doesn't matter, since nothing
 * leaves the server (P55). Returns how many were saved.
 */
async function embedAndSave(
  { db, clock, embedder }: EmbeddingDependencies,
  stale: Array<EmbeddingInput & { hash: string }>
): Promise<number> {
  const deleting = new Map<string, boolean>();
  const kept: typeof stale = [];
  for (const input of stale) {
    if (!deleting.has(input.userId))
      deleting.set(input.userId, (await getSettings(db, input.userId))?.deletionScheduled ?? true);
    if (!deleting.get(input.userId)) kept.push(input);
  }
  let saved = 0;
  for (let start = 0; start < kept.length; start += EMBED_LIMITS.texts) {
    const batch = kept.slice(start, start + EMBED_LIMITS.texts);
    const vectors = await embedder.embed(
      batch.map((input) => embeddingText(input)),
      "passage"
    );
    const now = clock.now();
    for (const [index, input] of batch.entries()) {
      const embedding = vectors[index];
      if (!embedding) continue;
      const values = { embedding, textHash: input.hash, model: embedder.model, updatedAt: now };
      try {
        await db
          .insert(discoveryEmbeddings)
          .values({ discoveryId: input.id, userId: input.userId, ...values })
          .onConflictDoUpdate({ target: discoveryEmbeddings.discoveryId, set: values });
        saved += 1;
      } catch (error) {
        // A Discovery deleted meanwhile: the foreign key refuses the row, and
        // there is nothing to embed any more. Anything else is a real failure.
        if (!isForeignKeyViolation(error)) throw error;
      }
    }
  }
  return saved;
}

/** The embedding job: one Discovery, after it was created or its Summary saved. */
export async function embedDiscovery(
  deps: EmbeddingDependencies,
  discoveryId: string
): Promise<boolean> {
  const stale = await staleAmong(deps, await embeddingInputs(deps, { ids: [discoveryId] }));
  return (await embedAndSave(deps, stale)) > 0;
}

const SWEEP_ID = "discoveries";

/**
 * Walks the whole library a page at a time, from where the last run stopped, and
 * embeds up to 50 Discoveries whose embedding is missing or stale (P62). This is
 * how the library from before M3 gets embedded, and how a lost job is recovered.
 * After the last page it starts again from the beginning.
 */
export async function sweepEmbeddings(deps: EmbeddingDependencies): Promise<number> {
  const { db, clock } = deps;
  const [position] = await db
    .select({ afterId: embeddingSweep.afterId })
    .from(embeddingSweep)
    .where(eq(embeddingSweep.id, SWEEP_ID));
  const page = await embeddingInputs(deps, {
    afterId: position?.afterId ?? null,
    limit: SWEEP_LIMITS.page,
  });
  const stale = (await staleAmong(deps, page)).slice(0, SWEEP_LIMITS.embed);
  const saved = await embedAndSave(deps, stale);
  // Stop at the last Discovery embedded when the cap was reached, else at the
  // page's end; an empty page means the walk is over and starts again.
  const last = stale.length === SWEEP_LIMITS.embed ? stale.at(-1)?.id : (page.at(-1)?.id ?? null);
  const values = { afterId: last ?? null, updatedAt: clock.now() };
  await db
    .insert(embeddingSweep)
    .values({ id: SWEEP_ID, ...values })
    .onConflictDoUpdate({ target: embeddingSweep.id, set: values });
  if (saved > 0) log.info("retrieval.embeddings_swept", { checked: page.length, saved });
  return saved;
}
