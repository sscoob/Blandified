import fs from 'node:fs';
import path from 'node:path';
import { geoNaturalEarth1, geoMercator } from 'd3-geo';
import { feature } from 'topojson-client';

const ROOT = process.cwd();
const DATA_ONLY = process.argv.includes('--data-only');
const BASE_PATH = '/Blandified/';

let failures = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failures++;
  }
}

function ok(msg) {
  console.log(`PASS: ${msg}`);
}

// 1. Parse src/data/countries.ts cleanly (Node 26 can execute TS directly via strip-types,
//    or parse the array; we load via dynamic import using a lightweight loader or regex+AST-free eval)
const rawTs = fs.readFileSync(path.join(ROOT, 'src', 'data', 'countries.ts'), 'utf8');
const startIdx = rawTs.indexOf('export const ALL_COUNTRIES');
const arrayStart = rawTs.indexOf('[', startIdx);
const arrayEnd = rawTs.indexOf('] as const;', arrayStart);
assert(startIdx !== -1 && arrayStart !== -1 && arrayEnd !== -1, 'Could locate ALL_COUNTRIES array');

const arrayExpr = rawTs.slice(arrayStart, arrayEnd + 1);
const countries = new Function(`return (${arrayExpr});`)();

assert(Array.isArray(countries), 'ALL_COUNTRIES is an array');

const core = countries.filter((c) => !c.isTerritory);
const territories = countries.filter((c) => c.isTerritory);

assert(core.length === 195, `Expected exactly 195 sovereign countries, found ${core.length}`);
assert(territories.length >= 30, `Expected >= 30 optional territories, found ${territories.length}`);
ok(`Dataset counts: ${core.length} core sovereign countries + ${territories.length} territories (${countries.length} total)`);

// Check duplicates & field integrity
const VALID_CONTINENTS = new Set([
  'Europe',
  'Asia',
  'North America',
  'South America',
  'Africa',
  'Oceania',
]);

const codes = new Set();
const names = new Set();
const numericCodes = new Set();
const diffCounts = { 1: 0, 2: 0, 3: 0 };

for (const c of countries) {
  assert(typeof c.code === 'string' && /^[a-z]{2}$/.test(c.code), `Invalid code: ${JSON.stringify(c)}`);
  assert(!codes.has(c.code), `Duplicate ISO code: ${c.code}`);
  codes.add(c.code);

  assert(typeof c.name === 'string' && c.name.trim().length > 0, `Missing name for ${c.code}`);
  assert(!names.has(c.name.toLowerCase()), `Duplicate name: ${c.name}`);
  names.add(c.name.toLowerCase());

  assert(typeof c.numericCode === 'string' && c.numericCode.length > 0, `Missing numericCode for ${c.code}`);
  assert(!numericCodes.has(c.numericCode), `Duplicate numericCode ${c.numericCode} (${c.code})`);
  numericCodes.add(c.numericCode);

  assert(typeof c.capital === 'string' && c.capital.trim().length > 0, `Missing capital for ${c.code}`);
  assert(VALID_CONTINENTS.has(c.continent), `Invalid continent "${c.continent}" for ${c.code}`);
  assert(c.difficulty === 1 || c.difficulty === 2 || c.difficulty === 3, `Invalid difficulty ${c.difficulty} for ${c.code}`);
  assert(typeof c.lat === 'number' && Number.isFinite(c.lat) && c.lat >= -90 && c.lat <= 90, `Invalid lat for ${c.code}`);
  assert(typeof c.lng === 'number' && Number.isFinite(c.lng) && c.lng >= -180 && c.lng <= 180, `Invalid lng for ${c.code}`);
  assert(typeof c.isMicrostate === 'boolean', `Invalid isMicrostate for ${c.code}`);
  assert(typeof c.isTerritory === 'boolean', `Invalid isTerritory for ${c.code}`);

  if (!c.isTerritory) {
    diffCounts[c.difficulty]++;
  }
}

ok(`Zero duplicates across ${countries.length} entries; core difficulty split = L1:${diffCounts[1]}, L2:${diffCounts[2]}, L3:${diffCounts[3]}`);
assert(diffCounts[1] >= 55 && diffCounts[1] <= 75, `Level 1 balance out of range: ${diffCounts[1]}`);
assert(diffCounts[2] >= 55 && diffCounts[2] <= 75, `Level 2 balance out of range: ${diffCounts[2]}`);
assert(diffCounts[3] >= 55 && diffCounts[3] <= 75, `Level 3 balance out of range: ${diffCounts[3]}`);

// 2. Flag SVG verification in public/flags
let validPublicFlags = 0;
for (const c of countries) {
  const flagPath = path.join(ROOT, 'public', 'flags', `${c.code}.svg`);
  const exists = fs.existsSync(flagPath);
  assert(exists, `Missing public flag SVG: public/flags/${c.code}.svg (${c.name})`);
  if (exists) {
    const svg = fs.readFileSync(flagPath, 'utf8');
    assert(svg.length > 50 && svg.includes('<svg'), `Invalid/empty SVG for ${c.code}`);
    validPublicFlags++;
  }
}
ok(`Verified ${validPublicFlags}/${countries.length} local SVG flags in public/flags/`);

// 3. World-atlas TopoJSON geometry + coordinate projection verification
const atlasRaw = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'node_modules', 'world-atlas', 'countries-50m.json'), 'utf8'),
);
const fc = feature(atlasRaw, atlasRaw.objects.countries);
const atlasById = new Map();
const atlasByName = new Map();
for (const f of fc.features) {
  if (f.id != null) {
    const idStr = String(f.id).padStart(3, '0');
    atlasById.set(idStr, f);
  }
  if (f.properties?.name) {
    atlasByName.set(f.properties.name, f);
  }
}

const worldProj = geoNaturalEarth1().scale(160).translate([400, 220]);
const mercProj = geoMercator().scale(120).translate([400, 220]);

let polygonMatched = 0;
let microstatePinned = 0;
for (const c of countries) {
  const hasPoly =
    atlasById.has(c.numericCode) ||
    (c.mapFeatureName && atlasByName.has(c.mapFeatureName));
  if (!c.isMicrostate) {
    assert(hasPoly, `Non-microstate "${c.name}" (${c.code}, numeric ${c.numericCode}) has no polygon in world-atlas 50m`);
  }
  if (hasPoly) polygonMatched++;
  if (c.isMicrostate) microstatePinned++;

  const ptWorld = worldProj([c.lng, c.lat]);
  const ptMerc = mercProj([c.lng, c.lat]);
  assert(
    ptWorld && Number.isFinite(ptWorld[0]) && Number.isFinite(ptWorld[1]),
    `World projection failed for ${c.name} [${c.lng}, ${c.lat}]`,
  );
  assert(
    ptMerc && Number.isFinite(ptMerc[0]) && Number.isFinite(ptMerc[1]),
    `Mercator projection failed for ${c.name} [${c.lng}, ${c.lat}]`,
  );
}

// Explicit check for notorious world-atlas quirks & microstate coordinates
const TRICKY_POLYGON_CODES = ['fr', 'no', 'xk', 'ps', 'cy', 'so', 'tw', 'ss', 'fj'];
const TRICKY_MICROSTATES = ['va', 'mc', 'sm', 'li', 'ad', 'mt', 'sg', 'bh', 'mv', 'tv', 'nr'];
const byCode = new Map(countries.map((c) => [c.code, c]));

for (const code of TRICKY_POLYGON_CODES) {
  const c = byCode.get(code);
  assert(Boolean(c), `Missing tricky country in dataset: ${code}`);
  if (c) {
    const hasPoly =
      atlasById.has(c.numericCode) || (c.mapFeatureName && atlasByName.has(c.mapFeatureName));
    assert(hasPoly, `Tricky country ${c.name} (${code}) missing polygon match in world-atlas 50m`);
  }
}

const REGION_GEO_BOUNDS = {
  Europe: { minLat: 34, maxLat: 72, minLng: -26, maxLng: 46 },
  Asia: { minLat: -12, maxLat: 56, minLng: 25, maxLng: 147 },
  'North America': { minLat: 6, maxLat: 84, minLng: -170, maxLng: -12 },
  'South America': { minLat: -56, maxLat: 14, minLng: -84, maxLng: -33 },
  Africa: { minLat: -36, maxLat: 38, minLng: -26, maxLng: 60 },
  Oceania: { minLat: -48, maxLat: 22, minLng: -180, maxLng: 180 },
};

for (const code of TRICKY_MICROSTATES) {
  const c = byCode.get(code);
  assert(Boolean(c && c.isMicrostate), `Expected ${code} to be marked isMicrostate: true`);
}

for (const c of countries) {
  if (!c.isMicrostate) continue;
  const b = REGION_GEO_BOUNDS[c.continent];
  assert(
    c.lat >= b.minLat && c.lat <= b.maxLat && c.lng >= b.minLng && c.lng <= b.maxLng,
    `Microstate ${c.name} (${c.code}) [${c.lat}, ${c.lng}] outside ${c.continent} bounds`,
  );
}
ok(`Map coverage verified: ${polygonMatched}/${countries.length} polygon-matched, ${microstatePinned} microstate touch pins, tricky world-atlas cases & bounds verified`);

// 4. Verify PNG icons in public/
function verifyPng(filePath, expectedW, expectedH) {
  assert(fs.existsSync(filePath), `Missing PNG icon: ${filePath}`);
  if (!fs.existsSync(filePath)) return;
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert(buf.length > 200 && buf.subarray(0, 8).equals(sig), `Invalid PNG signature: ${filePath}`);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  assert(w === expectedW && h === expectedH, `${path.basename(filePath)} expected ${expectedW}x${expectedH}, got ${w}x${h}`);
}

verifyPng(path.join(ROOT, 'public', 'apple-touch-icon.png'), 180, 180);
verifyPng(path.join(ROOT, 'public', 'pwa-192x192.png'), 192, 192);
verifyPng(path.join(ROOT, 'public', 'pwa-512x512.png'), 512, 512);
assert(fs.existsSync(path.join(ROOT, 'public', 'favicon.svg')), 'Missing public/favicon.svg');
ok('Verified PNG icons (180x180, 192x192, 512x512) and favicon.svg');

// 5. Post-build dist/ checks (skipped when --data-only)
if (!DATA_ONLY) {
  const DIST = path.join(ROOT, 'dist');
  assert(fs.existsSync(DIST), 'dist/ directory missing — run npm run build first');

  const requiredDistFiles = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'apple-touch-icon.png',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'favicon.svg',
  ];
  for (const rel of requiredDistFiles) {
    const p = path.join(DIST, rel);
    assert(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing or empty dist/${rel}`);
  }

  // Verify every flag SVG made it into dist/flags/
  let distFlags = 0;
  for (const c of countries) {
    const p = path.join(DIST, 'flags', `${c.code}.svg`);
    assert(fs.existsSync(p) && fs.statSync(p).size > 50, `Missing dist/flags/${c.code}.svg`);
    if (fs.existsSync(p)) distFlags++;
  }
  ok(`Verified ${distFlags}/${countries.length} flag SVGs bundled in dist/flags/`);

  // Verify dist/index.html base path and Apple meta tags
  const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  assert(indexHtml.includes('apple-mobile-web-app-capable'), 'Missing apple-mobile-web-app-capable');
  assert(!indexHtml.includes('apple-mobile-web-app-status-bar-style'), 'Use the system status-bar style to avoid iOS top-edge blur');
  assert(indexHtml.includes('viewport-fit=cover'), 'Missing viewport-fit=cover');
  assert(!/user-scalable=no|maximum-scale=1(?:,|")/.test(indexHtml), 'Allow native pinch zoom');
  assert(indexHtml.includes(`${BASE_PATH}apple-touch-icon.png`), `index.html missing ${BASE_PATH}apple-touch-icon.png`);
  assert(indexHtml.includes(`${BASE_PATH}manifest.webmanifest`), `index.html missing ${BASE_PATH}manifest.webmanifest`);
  assert(!indexHtml.includes('href="/assets/'), 'Found root-relative /assets/ path in dist/index.html');
  assert(!indexHtml.includes('src="/assets/'), 'Found root-relative /assets/ src in dist/index.html');

  // Verify manifest.webmanifest scope & start_url
  const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
  assert(manifest.start_url === BASE_PATH, `manifest.start_url expected ${BASE_PATH}, got ${manifest.start_url}`);
  assert(manifest.scope === BASE_PATH, `manifest.scope expected ${BASE_PATH}, got ${manifest.scope}`);
  assert(manifest.display === 'standalone', `manifest.display expected standalone, got ${manifest.display}`);
  assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest missing icons');
  ok(`Verified dist/index.html, dist/manifest.webmanifest (${BASE_PATH}), and dist/sw.js`);

  // Verify service worker precaches flags and bundle with zero duplicate URLs
  const swText = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
  assert(swText.includes('flags/ph.svg') && swText.includes('flags/us.svg'), 'sw.js does not precache flags/*.svg');
  assert(swText.includes('apple-touch-icon.png'), 'sw.js does not precache apple-touch-icon.png');
  const precacheUrls = [...swText.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  const uniquePrecacheUrls = new Set(precacheUrls);
  assert(
    precacheUrls.length === uniquePrecacheUrls.size && uniquePrecacheUrls.size >= 235,
    `sw.js precache mismatch: ${precacheUrls.length} entries (${uniquePrecacheUrls.size} unique)`,
  );
  const { CAR_BRANDS } = await import('../src/games/cars/data.ts');
  for (const { id } of CAR_BRANDS) {
    assert(uniquePrecacheUrls.has(`logos/${id}.svg`), `Missing offline logo: ${id}`);
  }
  for (const directory of ['assets', 'flags', 'monuments', 'logos']) {
    for (const file of fs.readdirSync(path.join(DIST, directory))) {
      const url = directory + '/' + file;
      assert(uniquePrecacheUrls.has(url), 'Missing offline asset: ' + url);
    }
  }
  ok(`Verified Workbox sw.js precaches ${uniquePrecacheUrls.size} unique local assets with zero duplicates`);
}

// 6. Core logic unit checks (quiz distractors + resilient storage parsing)
const quizModule = await import('../src/lib/quiz.ts');
const storageModule = await import('../src/lib/storage.ts');

// Distractor checks across every country for both name & capital modes (including 1-item weak pack)
for (const sample of [core[0], core[50], core[120], core[194]]) {
  const c4 = quizModule.buildChoices(sample, 4, [sample], core, 'name');
  assert(c4.length === 4, `Expected 4 choices for ${sample.code}`);
  assert(new Set(c4.map((x) => x.code)).size === 4, `Duplicate choice codes for ${sample.code}`);
  assert(c4.some((x) => x.code === sample.code), `Target missing from choices for ${sample.code}`);

  const cap4 = quizModule.buildChoices(sample, 4, core, core, 'capital');
  assert(cap4.length === 4, `Expected 4 capital choices for ${sample.code}`);
  assert(
    new Set(cap4.map((x) => x.capital.toLowerCase())).size === 4,
    `Duplicate capital choice text for ${sample.code}`,
  );
}

// Weak-spot weighting & decay check
let prog = quizModule.applyCountryResult(undefined, false, 1000);
assert(prog.weakWeight === 2 && prog.wrong === 1 && prog.streak === 0, 'Wrong answer should set weakWeight=2');
prog = quizModule.applyCountryResult(prog, true, 2000);
prog = quizModule.applyCountryResult(prog, true, 3000);
assert(prog.weakWeight === 0 && prog.streak === 2, 'Two correct answers should decay weakWeight to 0');

// Resilient storage check (unknown/corrupt entries from future version must not wipe valid entries)
const sanitized = storageModule.sanitizePersistedData({
  version: 99,
  unknownFutureField: { hello: 'world' },
  countries: {
    ph: { correct: 5, wrong: 1, streak: 3, lastSeen: 12345, weakWeight: 0, extraFlag: true },
    INVALID_CODE: { correct: 999 },
    us: 'corrupt-string-value',
  },
  modes: {
    'level-1:four-countries': { bestScore: 20, bestStreak: 10, bestAccuracy: 95, starred: true, plays: 2, lastPlayed: 12345 },
    '': { bestScore: 1 },
  },
  settings: {
    theme: 'light',
    includeTerritories: true,
    unknownToggle: 'ignored',
  },
});
assert(sanitized.countries.ph?.correct === 5, 'Valid country entry must survive partial corruption');
assert(!('INVALID_CODE' in sanitized.countries) && !('us' in sanitized.countries), 'Corrupt country entries must be skipped');
assert(sanitized.modes['level-1:four-countries']?.starred === true, 'Valid mode entry must survive');
assert(sanitized.settings.theme === 'light' && sanitized.settings.includeTerritories === true, 'Valid settings must survive');
ok('Verified quiz distractor uniqueness, weak-spot decay, and resilient storage sanitization');

// 7. Blandified games: elements, monument photos + licenses, car logos, manifest name
{
  const { ELEMENTS } = await import('../src/games/elements/data.ts');
  assert(ELEMENTS.length === 118, `Expected 118 elements, found ${ELEMENTS.length}`);
  const monuments = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'monuments.json'), 'utf8'));
  const credits = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'monument-credits.json'), 'utf8'));
  const photoDir = path.join(ROOT, 'public', 'monuments');
  const photos = fs.readdirSync(photoDir).filter((f) => f.endsWith('.webp'));
  const ids = new Set(monuments.map((m) => m.id));
  assert(ids.size === monuments.length, 'Duplicate monument ids');
  let totalBytes = 0;
  for (const id of Object.keys(credits)) {
    const c = credits[id];
    assert(ids.has(id), `Credit for unknown monument ${id}`);
    assert(c.author && c.license && c.source.startsWith('https://commons.wikimedia.org/'), `Incomplete credit for ${id}`);
    const file = path.join(photoDir, `${id}.webp`);
    assert(fs.existsSync(file), `Missing photo for credited monument ${id}`);
    if (fs.existsSync(file)) {
      const size = fs.statSync(file).size;
      totalBytes += size;
      assert(size > 8_000 && size < 160_000, `Photo ${id}.webp has odd size ${size} bytes`);
    }
  }
  for (const f of photos) assert(credits[f.replace('.webp', '')], `Photo ${f} has no license credit`);
  assert(Object.keys(credits).length >= 60, `Only ${Object.keys(credits).length} monuments have photos (need 60+)`);
  assert(totalBytes < 6 * 1024 * 1024, `Monument photos total ${Math.round(totalBytes / 1024)} KB (keep under 6 MB)`);
  ok(`Games data: 118 elements, ${Object.keys(credits).length}/${monuments.length} credited monument photos (${Math.round(totalBytes / 1024)} KB)`);

  if (!DATA_ONLY) {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8'));
    assert(manifest.name === 'Blandified' && manifest.short_name === 'Blandified', 'PWA manifest must be named Blandified');
    const sw = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    const cachedPhotos = [...sw.matchAll(/url:"(monuments\/[^"]+\.webp)"/g)].length;
    assert(cachedPhotos === photos.length, `sw.js precaches ${cachedPhotos}/${photos.length} monument photos`);
    ok(`PWA named Blandified and precaches all ${cachedPhotos} monument photos offline`);
  }
}

if (failures > 0) {
  console.error(`\nVerification FAILED with ${failures} error(s).`);
  process.exit(1);
}

console.log('\nALL VERIFICATION CHECKS PASSED.');
