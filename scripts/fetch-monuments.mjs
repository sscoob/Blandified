// One-time asset fetcher for the Famous Monuments game.
// Downloads each monument's Wikipedia lead photo (Wikimedia Commons files only, never
// local non-free files) re-encoded to a small WebP (max 600px) into public/monuments/, and records
// author + license for the in-app Credits list in src/data/monument-credits.json.
// Usage: node scripts/fetch-monuments.mjs [--force] [id=Commons_File_Name.jpg ...]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'monuments');
const CREDITS = path.join(ROOT, 'src', 'data', 'monument-credits.json');
const UA = 'BlandifiedAssetFetcher/1.0 (offline quiz build script)';
const WIDTH = 960; // a standard Wikimedia thumbnail size; re-encoded below
const FORCE = process.argv.includes('--force');
const overrides = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((a) => a.includes('='))
    .map((a) => a.split(/=(.*)/s).slice(0, 2)),
);

const monuments = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'monuments.json'), 'utf8'));
const credits = fs.existsSync(CREDITS) ? JSON.parse(fs.readFileSync(CREDITS, 'utf8')) : {};
fs.mkdirSync(OUT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (html) =>
  String(html ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  throw new Error(`Gave up on ${url}`);
}

const FREE = /^(CC0|CC BY(-SA)? [0-9.]+|Public domain|PD|CC BY-SA [0-9.]+ [a-z]{2}|CC BY [0-9.]+ [a-z]{2}|GFDL|Attribution|FAL|Free Art License|KOGL Type 1)/i;

async function saveCandidate(m, fileName) {
  const info = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=${WIDTH}&titles=${encodeURIComponent(`File:${fileName}`)}`,
  );
  const page = Object.values(info.query.pages)[0];
  const ii = page?.imageinfo?.[0];
  if (!ii || page.missing !== undefined) throw new Error(`not on Commons (likely non-free): ${fileName}`);
  if (!/jpeg|png|webp/.test(ii.mime)) throw new Error(`unsupported mime ${ii.mime}`);
  const meta = ii.extmetadata ?? {};
  const license = strip(meta.LicenseShortName?.value);
  if (!FREE.test(license)) throw new Error(`license not free: ${license}`);
  const img = await fetch(ii.thumburl, { headers: { 'User-Agent': UA } });
  if (!img.ok) throw new Error(`image HTTP ${img.status}`);
  const buf = await sharp(Buffer.from(await img.arrayBuffer()))
    .rotate()
    .resize(600, 600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 70 })
    .toBuffer();
  fs.writeFileSync(path.join(OUT_DIR, `${m.id}.webp`), buf);
  credits[m.id] = {
    file: fileName,
    author: strip(meta.Artist?.value).slice(0, 160) || 'Unknown',
    license,
    source: ii.descriptionurl,
  };
  return { file: fileName, license, kb: Math.round(buf.length / 1024) };
}

let failed = 0;
for (const m of monuments) {
  const file = path.join(OUT_DIR, `${m.id}.webp`);
  if (!FORCE && !overrides[m.id] && fs.existsSync(file) && credits[m.id]) continue;
  try {
    const candidates = [];
    if (overrides[m.id]) candidates.push(overrides[m.id]);
    else {
      const q = await getJson(
        `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=name&redirects=1&titles=${encodeURIComponent(m.wiki)}`,
      );
      const lead = Object.values(q.query.pages)[0]?.pageimage;
      if (lead) candidates.push(lead);
    }
    let saved = null;
    const reasons = [];
    for (let i = 0; i < candidates.length && !saved; i++) {
      try {
        saved = await saveCandidate(m, candidates[i]);
      } catch (err) {
        reasons.push(err.message);
        // Lead image unusable (SVG map, non-free, unknown license): search Commons once for a free photo.
        if (i === candidates.length - 1 && !overrides[m.id] && candidates.length < 6) {
          const found = await getJson(
            `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=5&srsearch=${encodeURIComponent(`${m.name} ${m.city} filetype:bitmap`)}`,
          );
          for (const r of found.query.search) candidates.push(r.title.replace(/^File:/, ''));
        }
      }
    }
    if (!saved) throw new Error(reasons.join(' | ') || 'no lead image');
    console.log(`OK   ${m.id} (${saved.kb} KB, ${saved.license}) ${saved.file}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${m.id}: ${err.message}`);
  }
  await sleep(1500);
}

const ordered = Object.fromEntries(monuments.filter((m) => credits[m.id]).map((m) => [m.id, credits[m.id]]));
fs.writeFileSync(CREDITS, `${JSON.stringify(ordered, null, 2)}\n`);
console.log(`Done. ${Object.keys(ordered).length}/${monuments.length} with credits, ${failed} failed.`);
process.exitCode = failed ? 1 : 0;
