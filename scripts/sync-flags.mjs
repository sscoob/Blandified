import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const COUNTRIES_FILE = path.join(ROOT, 'src', 'data', 'countries.ts');
const FLAG_SRC_DIR = path.join(ROOT, 'node_modules', 'flag-icons', 'flags', '4x3');
const FLAG_OUT_DIR = path.join(ROOT, 'public', 'flags');

fs.mkdirSync(FLAG_OUT_DIR, { recursive: true });

const content = fs.readFileSync(COUNTRIES_FILE, 'utf8');
const codes = [...content.matchAll(/\{\s*code:\s*'([a-z]{2})'/g)].map((m) => m[1]);

if (codes.length === 0) {
  console.error('No country codes found in src/data/countries.ts');
  process.exit(1);
}

const uniqueCodes = new Set(codes);
if (uniqueCodes.size !== codes.length) {
  console.error(`Duplicate country codes detected (${codes.length} total, ${uniqueCodes.size} unique)`);
  process.exit(1);
}

// Clean any stale flags in public/flags that are not in the dataset
for (const existing of fs.readdirSync(FLAG_OUT_DIR)) {
  if (existing.endsWith('.svg')) {
    const code = existing.slice(0, -4);
    if (!uniqueCodes.has(code)) {
      fs.unlinkSync(path.join(FLAG_OUT_DIR, existing));
    }
  }
}

let copied = 0;
let totalBytes = 0;
const missing = [];

for (const code of uniqueCodes) {
  const src = path.join(FLAG_SRC_DIR, `${code}.svg`);
  if (!fs.existsSync(src)) {
    missing.push(code);
    continue;
  }
  const dest = path.join(FLAG_OUT_DIR, `${code}.svg`);
  const buf = fs.readFileSync(src);
  fs.writeFileSync(dest, buf);
  copied++;
  totalBytes += buf.length;
}

if (missing.length > 0) {
  console.error(`Missing flag SVGs in flag-icons: ${missing.join(', ')}`);
  process.exit(1);
}

console.log(`Synced ${copied} flag SVGs to public/flags/ (${(totalBytes / 1024).toFixed(1)} KB total)`);
