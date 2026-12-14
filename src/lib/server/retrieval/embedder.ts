// Retrieval module: the Embedder port (M3 spec, "Ports"). An embedding is a list
// of 384 numbers that captures a text's meaning; two texts about the same idea,
// in French or English, get close vectors. Vectors are normalised, so their
// closeness is the cosine similarity.
import { EMBEDDING_DIMENSIONS } from "../db/schema";

/** `passage` for a Discovery, `query` for a search or a question (the model expects the prefix). */
export type EmbedKind = "passage" | "query";

export type Embedder = {
  /** Stored with each embedding, so a change of model shows which ones are stale. */
  model: string;
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
};

/** The `EMBEDDINGS` server setting (P56): off by default. */
export type EmbeddingsSetting = "off" | "on" | "fake";

export function parseEmbeddingsSetting(value: string | undefined): EmbeddingsSetting {
  return value === "on" || value === "fake" ? value : "off";
}

/** The model of P53, from Hugging Face's ONNX conversion. */
export const EMBEDDING_MODEL = "Xenova/multilingual-e5-small";

/** Most texts and characters one call embeds (spec, "Privacy and security"). */
export const EMBED_LIMITS = { texts: 16, characters: 2_000 } as const;

/**
 * The model on this machine, loaded once from files built into the app (P62):
 * nothing is downloaded at start-up. `modelDir` holds `Xenova/multilingual-e5-small/…`.
 * About 500 MB of memory (research/m3-embeddings-measurement.md).
 */
export async function createLocalEmbedder(modelDir: string): Promise<Embedder> {
  const { env, pipeline } = await import("@huggingface/transformers");
  env.allowRemoteModels = false;
  env.localModelPath = modelDir;
  const extract = await pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  return {
    model: `${EMBEDDING_MODEL}@q8`,
    async embed(texts, kind) {
      if (texts.length === 0) return [];
      // The tokenizer cuts each text at the model's 512 tokens (P57).
      const output = await extract(
        texts.map((text) => `${kind}: ${text}`),
        { pooling: "mean", normalize: true }
      );
      return output.tolist() as number[][];
    },
  };
}

/**
 * A stand-in for tests, Playwright and local development (`EMBEDDINGS=fake`):
 * each word, lower-cased and without accents, adds to one of the 384 numbers,
 * so texts that share words are close and others aren't. Deterministic.
 */
export function createWordEmbedder(): Embedder {
  return {
    model: "fake-words",
    embed(texts) {
      return Promise.resolve(texts.map(wordVector));
    },
  };
}

function wordVector(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words =
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .match(/\p{L}{3,}/gu) ?? [];
  for (const word of words) {
    let hash = 2166136261;
    for (const char of word) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
    vector[(hash >>> 0) % EMBEDDING_DIMENSIONS] =
      (vector[(hash >>> 0) % EMBEDDING_DIMENSIONS] ?? 0) + 1;
  }
  // A text with no words still gets a valid vector (a zero vector has no direction).
  if (words.length === 0) vector[0] = 1;
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}

/**
 * The least cosine similarity for a meaning match in search, and for a Related
 * Discovery (M3 ticket 01; measured in docs/research/m3-thresholds.md). This
 * model gives even unrelated texts fairly high scores, so the floors are high.
 */
export const SIMILARITY_THRESHOLDS = { search: 0.81, related: 0.86 } as const;
