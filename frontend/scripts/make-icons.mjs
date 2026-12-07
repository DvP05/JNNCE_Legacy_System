// Generates public/icons/icon-{192,512}.png: a white "JL" monogram on the brand
// colour. No dependencies; PNG is encoded by hand with node:zlib.
// Run: node scripts/make-icons.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const BG = [0x17, 0x17, 0x17]; // --primary (oklch 0.205 0 0)
const FG = [0xff, 0xff, 0xff];
const J = ["####", "..#.", "..#.", "..#.", "..#.", "#.#.", ".##."];
const L = ["#...", "#...", "#...", "#...", "#...", "#...", "####"];
const GRID_W = 9; // 4 + 1 gap + 4
const GRID_H = 7;

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function render(size) {
  const cell = Math.floor((size * 0.56) / GRID_W);
  const x0 = Math.floor((size - cell * GRID_W) / 2);
  const y0 = Math.floor((size - cell * GRID_H) / 2);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - x0) / cell);
      const gy = Math.floor((y - y0) / cell);
      let on = false;
      if (x >= x0 && y >= y0 && gx < GRID_W && gy < GRID_H) {
        if (gx < 4) on = J[gy][gx] === "#";
        else if (gx >= 5) on = L[gy][gx - 5] === "#";
      }
      const c = on ? FG : BG;
      raw.set(c, row + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");
fs.mkdirSync(outDir, { recursive: true });
for (const size of [192, 512]) {
  const file = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(file, render(size));
  console.log("wrote", file);
}
