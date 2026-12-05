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
 * Evaluate minimalist Atlas globe icon at normalized coordinates (nx, ny) in [-1, 1].
 * Full-bleed matte obsidian (#09090B) canvas so iOS home screen mask has zero white seams.
 */
function sampleIcon(nx, ny) {
  // Base background #09090B with subtle dark center radial sheen (#111116)
  const r2 = nx * nx + ny * ny;
  const glow = Math.max(0, 1 - Math.sqrt(r2) * 1.15);
  const col = [9 + glow * 7, 9 + glow * 7, 11 + glow * 10];

  const R = 0.54;
  const stroke = 0.026;
  const thinStroke = 0.019;
  const dist = Math.hypot(nx, ny);

  // Subtle filled disc interior (#13131A)
  if (dist < R) {
    blendOver(col, 19, 19, 25, 0.85);
  }

  // Subtle latitude/longitude grid inside the globe
  if (dist < R - stroke * 0.35) {
    // Equator
    const eqDist = Math.abs(ny);
    if (eqDist < thinStroke) {
      blendOver(col, 250, 250, 250, 0.42);
    }

    // Upper & lower parallels (y = +/- 0.25)
    const latOffset = 0.245;
    const latDist = Math.min(Math.abs(ny - latOffset), Math.abs(ny + latOffset));
    if (latDist < thinStroke * 0.85) {
      blendOver(col, 250, 250, 250, 0.28);
    }

    // Central meridian (x = 0)
    const pmDist = Math.abs(nx);
    if (pmDist < thinStroke * 0.85) {
      blendOver(col, 250, 250, 250, 0.28);
    }

    // Elliptical meridian (semi-axes rx = 0.275, ry = R)
    const rx = 0.275;
    const ry = R;
    const ex = nx / rx;
    const ey = ny / ry;
    const eNorm = Math.hypot(ex, ey);
    const eGrad = Math.hypot(nx / (rx * rx), ny / (ry * ry));
    const eDist = eGrad > 1e-6 ? Math.abs(eNorm - 1) / (eGrad / Math.max(eNorm, 1e-6)) : 1;
    if (eDist < thinStroke * 0.95) {
      blendOver(col, 250, 250, 250, 0.42);
    }
  }

  // Crisp outer globe ring (#FAFAFA)
  const ringDist = Math.abs(dist - R);
  if (ringDist < stroke) {
    blendOver(col, 250, 250, 250, 0.96);
  }

  // Accent Indigo (#6366F1) locator marker + halo on northeast quadrant
  const px = 0.21;
  const py = -0.17;
  const pDist = Math.hypot(nx - px, ny - py);
  if (pDist < 0.165) {
    const halo = Math.max(0, 1 - pDist / 0.165);
    blendOver(col, 99, 102, 241, halo * halo * 0.45);
  }
  if (Math.abs(pDist - 0.105) < 0.017) {
    blendOver(col, 129, 140, 248, 0.95);
  }
  if (pDist < 0.062) {
    blendOver(col, 99, 102, 241, 1);
  }
  if (pDist < 0.024) {
    blendOver(col, 250, 250, 250, 1);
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

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <circle cx="32" cy="32" r="18" fill="#131319" stroke="#FAFAFA" stroke-width="2.2"/>
  <ellipse cx="32" cy="32" rx="9" ry="18" stroke="#FAFAFA" stroke-opacity="0.45" stroke-width="1.5"/>
  <line x1="14" y1="32" x2="50" y2="32" stroke="#FAFAFA" stroke-opacity="0.45" stroke-width="1.5"/>
  <line x1="17" y1="24" x2="47" y2="24" stroke="#FAFAFA" stroke-opacity="0.28" stroke-width="1.3"/>
  <line x1="17" y1="40" x2="47" y2="40" stroke="#FAFAFA" stroke-opacity="0.28" stroke-width="1.3"/>
  <circle cx="39" cy="26" r="4.5" stroke="#818CF8" stroke-width="1.4" fill="#6366F1" fill-opacity="0.2"/>
  <circle cx="39" cy="26" r="2.2" fill="#6366F1"/>
  <circle cx="39" cy="26" r="0.9" fill="#FAFAFA"/>
</svg>
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');
console.log('Generated favicon.svg');
