import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

// Precompute CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendOver(dst, r, g, b, a) {
  const inv = 1 - a;
  dst[0] = r * a + dst[0] * inv;
  dst[1] = g * a + dst[1] * inv;
  dst[2] = b * a + dst[2] * inv;
}

/**
 * Blandified mark: a 2x2 grid of rounded tiles (a collection of games) on a full-bleed
 * matte obsidian (#09090B) canvas, one tile in the indigo accent. nx, ny are in [-1, 1].
 */
const TILE = 0.46;
const GAP = 0.1;
const RADIUS = 0.11;
const TILES = [
  { cx: -(TILE + GAP) / 2, cy: -(TILE + GAP) / 2, color: [250, 250, 250], alpha: 0.96 },
  { cx: (TILE + GAP) / 2, cy: -(TILE + GAP) / 2, color: [250, 250, 250], alpha: 0.34 },
  { cx: -(TILE + GAP) / 2, cy: (TILE + GAP) / 2, color: [250, 250, 250], alpha: 0.34 },
  { cx: (TILE + GAP) / 2, cy: (TILE + GAP) / 2, color: [99, 102, 241], alpha: 1 },
];

function roundedRectDistance(nx, ny, cx, cy, half, radius) {
  const qx = Math.abs(nx - cx) - half + radius;
  const qy = Math.abs(ny - cy) - half + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function sampleIcon(nx, ny) {
  const r2 = nx * nx + ny * ny;
  const glow = Math.max(0, 1 - Math.sqrt(r2) * 1.15);
  const col = [9 + glow * 7, 9 + glow * 7, 11 + glow * 10];
  for (const t of TILES) {
    if (roundedRectDistance(nx, ny, t.cx, t.cy, TILE / 2, RADIUS) < 0) {
      blendOver(col, t.color[0], t.color[1], t.color[2], t.alpha);
    }
  }
  return col;
}

function renderIconPng(size, outPath) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4; // 4x4 supersampling for crisp anti-aliased edges
  const invTotal = 1 / (ss * ss);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        const ny = ((y + (sy + 0.5) / ss) / size) * 2 - 1;
        for (let sx = 0; sx < ss; sx++) {
          const nx = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const [sr, sg, sb] = sampleIcon(nx, ny);
          r += sr;
          g += sg;
          b += sb;
        }
      }
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(r * invTotal);
      rgba[idx + 1] = Math.round(g * invTotal);
      rgba[idx + 2] = Math.round(b * invTotal);
      rgba[idx + 3] = 255;
    }
  }

  const png = encodePngRgba(size, size, rgba);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${path.basename(outPath)} (${size}x${size}, ${png.length} bytes)`);
}

renderIconPng(180, path.join(PUBLIC_DIR, 'apple-touch-icon.png'));
renderIconPng(192, path.join(PUBLIC_DIR, 'pwa-192x192.png'));
renderIconPng(512, path.join(PUBLIC_DIR, 'pwa-512x512.png'));

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <rect x="13" y="13" width="17" height="17" rx="4.5" fill="#FAFAFA"/>
  <rect x="34" y="13" width="17" height="17" rx="4.5" fill="#FAFAFA" fill-opacity="0.34"/>
  <rect x="13" y="34" width="17" height="17" rx="4.5" fill="#FAFAFA" fill-opacity="0.34"/>
  <rect x="34" y="34" width="17" height="17" rx="4.5" fill="#6366F1"/>
</svg>
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');
console.log('Generated favicon.svg');
