// Fails when any page's first-load client JavaScript exceeds the P14 budget
// (about 200 KB compressed). Run after `npm run build`.
//
// First load of a page = SvelteKit's runtime entry (plus the client module it
// imports at startup), the app entry, the root layout (node 0) and the page's
// own node, with every static import they pull in. Sizes are gzip level 9.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_BYTES = 200 * 1024;
const clientDir = ".svelte-kit/output/client";
const manifest = JSON.parse(readFileSync(join(clientDir, ".vite/manifest.json"), "utf8"));

const keys = Object.keys(manifest);
const find = (suffix) => keys.find((key) => key.endsWith(suffix));

const runtime = find("runtime/client/entry.js");
const app = find("client-optimized/app.js");
const rootLayout = find("client-optimized/nodes/0.js");
if (!runtime || !app || !rootLayout) {
  console.error("check-bundle: unexpected manifest shape; update scripts/check-bundle.mjs");
  process.exit(1);
}
// Node 1 is the root error page; nodes from 2 up are layouts and pages.
const pageNodes = keys.filter((key) => /client-optimized\/nodes\/(\d+)\.js$/.exec(key)?.[1] > 1);

const gzipSize = new Map();
const sizeOf = (file) => {
  if (!gzipSize.has(file)) {
    gzipSize.set(file, gzipSync(readFileSync(join(clientDir, file)), { level: 9 }).length);
  }
  return gzipSize.get(file);
};

function collect(key, files) {
  const chunk = manifest[key];
  if (!chunk || files.has(chunk.file)) return;
  files.add(chunk.file);
  for (const imported of chunk.imports ?? []) collect(imported, files);
  if (key === runtime) {
    for (const imported of chunk.dynamicImports ?? []) collect(imported, files);
  }
}

let worst = { node: "(none)", bytes: 0 };
for (const node of pageNodes.length ? pageNodes : [rootLayout]) {
  const files = new Set();
  for (const root of [runtime, app, rootLayout, node]) collect(root, files);
  const bytes = [...files]
    .filter((file) => file.endsWith(".js"))
    .reduce((sum, file) => sum + sizeOf(file), 0);
  if (bytes > worst.bytes) worst = { node, bytes };
}

const kb = (bytes) => (bytes / 1024).toFixed(1);
const verdict = worst.bytes <= BUDGET_BYTES ? "OK" : "OVER BUDGET";
console.log(
  `First-load JS (gzip): heaviest page ${kb(worst.bytes)} KB of ${kb(BUDGET_BYTES)} KB budget (${worst.node}): ${verdict}`
);
if (worst.bytes > BUDGET_BYTES) process.exit(1);
