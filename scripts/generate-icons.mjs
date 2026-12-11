// Writes the placeholder app icons to static/ (ticket 19): an open book on the
// accent blue. Replace the PNGs with real artwork whenever there is a logo.
//   node scripts/generate-icons.mjs
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BACKGROUND = [0x1f, 0x5f, 0xbf];
const PAGE = [0xff, 0xff, 0xff];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function png(size, pixel) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    const offset = y * (size * 3 + 1);
    rows[offset] = 0; // no filter
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      rows.set([r, g, b], offset + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** An open book centred in the icon, `scale` of its width (maskable icons need a safe margin). */
function book(scale) {
  const half = scale / 2;
  return (u, v) => {
    const x = (u - 0.5) / half; // -1..1 across the book
    const y = (v - 0.5) / half;
    const inBook = Math.abs(x) <= 1 && y >= -0.7 && y <= 0.7;
    const spine = Math.abs(x) < 0.06;
    // Pages curve up gently towards the outer edges.
    const top = -0.7 + 0.12 * (1 - Math.abs(x));
    if (inBook && !spine && y >= top) return PAGE;
    return BACKGROUND;
  };
}

const icons = [
  ["static/icon-192.png", 192, book(0.62)],
  ["static/icon-512.png", 512, book(0.62)],
  ["static/icon-maskable-512.png", 512, book(0.46)],
  ["static/apple-touch-icon.png", 180, book(0.6)],
];
for (const [file, size, pixel] of icons) {
  writeFileSync(file, png(size, pixel));
  console.log(`wrote ${file}`);
}
