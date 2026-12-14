// Downloads the embedding model (M3, P53, P62) at a pinned revision and checks
// every file against its recorded SHA-256, so the app never downloads it at
// start-up and never runs a file that changed. Run by the Docker build, and
// locally before trying EMBEDDINGS=on: `npm run model:fetch`.
//
// multilingual-e5-small (MIT licence, intfloat), ONNX conversion by Xenova on
// Hugging Face, 8-bit weights. About 135 MB.
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MODEL = "Xenova/multilingual-e5-small";
const REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
const FILES = {
  "config.json": "cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1",
  "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
  "tokenizer_config.json": "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
  "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
};

const target = process.argv[2] ?? process.env["EMBEDDINGS_MODEL_DIR"] ?? "models";
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

for (const [file, expected] of Object.entries(FILES)) {
  const path = join(target, MODEL, file);
  const existing = await readFile(path).catch(() => null);
  if (existing && sha256(existing) === expected) {
    console.log(`ok       ${file}`);
    continue;
  }
  await mkdir(dirname(path), { recursive: true });
  const url = `https://huggingface.co/${MODEL}/resolve/${REVISION}/${file}`;
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${file}: HTTP ${String(response.status)}`);
  const partial = `${path}.partial`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  const actual = sha256(await readFile(partial));
  if (actual !== expected) {
    await rm(partial);
    throw new Error(`${file}: SHA-256 ${actual} doesn't match the recorded ${expected}`);
  }
  await rename(partial, path);
  console.log(`fetched  ${file}`);
}
console.log(`Model ready in ${join(target, MODEL)}`);
