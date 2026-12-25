import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { smokeFlashcards } from './smoke-flashcards.mjs';
import { smokeDaily } from './smoke-daily.mjs';
import { checkQuizComfort } from './smoke-quiz-comfort.mjs';
import { checkReferenceTools } from './smoke-references.mjs';

const ROOT = process.cwd();
const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}/Blandified/`;
const CDP_PORT = 9229;

// Every new Blandified game: hub, every mode, in a phone-sized viewport.
const GAME_MODES = {
  elements: ['names', 'symbols', 'six', 'blitz-names', 'blitz-symbols', 'atomic-numbers', 'from-numbers', 'locate', 'flashcards', 'reference'],
  monuments: ['names', 'photos', 'six', 'countries', 'blitz', 'flashcards', 'reference'],
  cars: ['names', 'logos', 'six', 'countries', 'blitz', 'flashcards', 'reference'],
};
const GAME_ROUTES = Object.entries(GAME_MODES).flatMap(([game, modes]) => [
  { name: `${game} hub`, hash: `#/g/${game}` },
  ...modes.map((m) => ({
    name: `${game} ${m}`,
    hash: `#/g/${game}/${m === 'six' ? 'all' : 'level-1'}/${m}`,
    zeroScroll: m !== 'reference',
  })),
]);

function findBrowser() {
  const candidates = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(root => [
      path.join(root, 'Google/Chrome/Application/chrome.exe'),
      path.join(root, 'Microsoft/Edge/Application/msedge.exe'),
      path.join(root, 'BraveSoftware/Brave-Browser/Application/brave.exe'),
    ]);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function waitForUrl(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Page eval exception: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`,
      );
    }
    return res.result?.value;
  }

  async drag(x1, y1, x2, y2, steps = 8, stepDelayMs = 16, duringDrag) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: x1,
      y: y1,
      button: 'left',
      clickCount: 1,
    });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        buttons: 1,
      });
      await sleep(stepDelayMs);
    }
    if (duringDrag) await duringDrag();
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: x2,
      y: y2,
      button: 'left',
      clickCount: 1,
    });
  }

  async pullSheet(x, y, distance, end = 'touchEnd') {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await this.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y + distance * step / 8 }],
      });
    }
    await this.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
  }

  close() {
    this.ws.close();
  }
}async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

const browserBin = findBrowser();
if (!browserBin) {
  console.error('No Chromium-based browser found for smoke test.');
  process.exit(1);
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-cdp-'));
let previewProc = null;
let browserProc = null;

try {
  previewProc = spawn(
    process.execPath,
    [
      path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--strictPort',
    ],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  await waitForUrl(BASE_URL);
  console.log(`Preview server up at ${BASE_URL} (PID ${previewProc.pid})`);

  browserProc = spawn(
    browserBin,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-gpu',
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  await waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page');
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('Could not find CDP page target');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  const cdp = new CdpClient(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
  });

  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });

  const routesToTest = [
    { name: 'Blandified Home', hash: '#/' },
    { name: 'Daily Challenge', hash: '#/daily', zeroScroll: true },
    { name: 'Atlas Home', hash: '#/atlas' },
    { name: 'Level 1 Pack', hash: '#/pack/level-1' },
    { name: 'Capitals Hub', hash: '#/track/capitals' },
    { name: 'Geography Hub', hash: '#/track/geography' },
    { name: '4 Countries Quiz', hash: '#/play/level-1/four-countries', zeroScroll: true },
    { name: '4 Flags Quiz', hash: '#/play/level-1/four-flags', zeroScroll: true },
    { name: 'Six Choices Quiz', hash: '#/play/europe/six-choices', zeroScroll: true },
    { name: 'Blitz Flags', hash: '#/play/level-1/blitz-flags', zeroScroll: true },
    { name: '1 Min Blitz', hash: '#/play/level-1/blitz-countries', zeroScroll: true },
    { name: 'Map Identify', hash: '#/play/europe/map-identify', zeroScroll: true },
    { name: 'Locate on Map', hash: '#/play/europe/map-locate', zeroScroll: true },
    { name: 'Capitals Quiz', hash: '#/play/asia/capitals', zeroScroll: true },
    { name: 'Capitals Reverse', hash: '#/play/asia/capitals-reverse', zeroScroll: true },
    { name: 'Flashcards', hash: '#/play/oceania/flashcards', zeroScroll: true },
    ...GAME_ROUTES,
    { name: 'Reference Atlas', hash: '#/play/all/atlas' },
  ];

  await cdp.send('Page.navigate', { url: BASE_URL });
  await sleep(900);
  if (await cdp.eval(`Boolean(document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]'))`)) {
    throw new Error('The PWA must use the system status-bar style to avoid iOS top-edge blur');
  }

  // Model WebKit's top-center sample, which includes boxes with pointer-events: none.
  const edgeOwnsSample = `(() => {
    const edge = document.querySelector('.status-bar-surface');
    edge.style.pointerEvents = 'auto';
    try {
      return document.elementFromPoint(innerWidth / 2, 4) === edge;
    } finally {
      edge.style.removeProperty('pointer-events');
    }
  })()`;
  if (!await cdp.eval(edgeOwnsSample)) throw new Error('App layers obscure the fixed status-bar sample');

  const readHeader = `(() => {
    const header = document.querySelector('header');
    if (!header) return null;
    const style = getComputedStyle(header);
    return {
      solid: style.backgroundColor === getComputedStyle(document.documentElement).backgroundColor,
      clear: style.filter === 'none' && style.backdropFilter === 'none',
      pinned: style.position === 'sticky' && style.top === '0px',
      padding: parseFloat(style.paddingTop),
      top: header.getBoundingClientRect().top,
    };
  })()`;

  for (const r of routesToTest) {
    await cdp.eval(`window.location.hash = ${JSON.stringify(r.hash)}`);
    await sleep(420);

    const metrics = await cdp.eval(`(() => {
      const imgs = [...document.querySelectorAll('img')];
      const brokenImgs = imgs.filter(img => img.complete && img.naturalWidth === 0).map(i => i.src);
      const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
      const scrollY = Math.max(document.documentElement.scrollHeight, document.querySelector('.app-viewport')?.scrollHeight ?? 0);
      const svgs = document.querySelectorAll('svg').length;
      const microPins = document.querySelectorAll('[data-microstate-pin]').length;
      const invalidPaths = [...document.querySelectorAll('svg path[d]')].filter(path => /NaN|Infinity/.test(path.getAttribute('d'))).length;
      const textLen = (document.body.innerText || '').trim().length;
      return { brokenImgs, overflowX, scrollY, innerHeight: window.innerHeight, svgs, microPins, invalidPaths, textLen };
    })()`);

    if (metrics.textLen < 10) throw new Error(`Route "${r.name}" rendered blank text!`);
    if (metrics.brokenImgs.length > 0) {
      throw new Error(`Route "${r.name}" has broken images: ${metrics.brokenImgs.join(', ')}`);
    }
    if (metrics.overflowX) {
      throw new Error(`Route "${r.name}" has horizontal overflow on 390px iPhone viewport`);
    }
    if (r.zeroScroll && metrics.scrollY > metrics.innerHeight) {
      throw new Error(
        `Route "${r.name}" exceeded zero-scroll 100dvh (${metrics.scrollY}px > ${metrics.innerHeight}px)`,
      );
    }
    if (r.hash === '#/play/europe/map-locate' && metrics.microPins !== 6) {
      throw new Error(`Expected exactly 6 European microstate pins, got ${metrics.microPins}`);
    }
    if (r.hash === '#/play/europe/map-identify' && metrics.microPins > 1) {
      throw new Error(`Map Identify must show at most 1 microstate pin, got ${metrics.microPins}`);
    }
    if (metrics.invalidPaths) throw new Error(`Route "${r.name}" rendered invalid SVG path data`);
    const header = await cdp.eval(readHeader);
    if (!header?.solid || !header.clear || !header.pinned || header.padding !== 10) {
      throw new Error(`Route "${r.name}" needs a solid, filter-free header flush with the top edge: ${JSON.stringify(header)}`);
    }
    console.log(
      `SMOKE PASS: ${r.name.padEnd(18)} | text=${metrics.textLen} | svgs=${metrics.svgs} | pins=${metrics.microPins} | height=${metrics.scrollY}/${metrics.innerHeight}`,
    );
  }

  const navigate = async (hash) => {
    await cdp.eval(`window.location.hash = ${JSON.stringify(hash)}`);
    await sleep(380);
  };

  const artifactsDir = path.join(ROOT, '.smoke-artifacts');
  fs.mkdirSync(artifactsDir, { recursive: true });
  const captureShot = async (filename) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(artifactsDir, filename), Buffer.from(data, 'base64'));
  };

  // A nonzero safe area must reserve exactly the reported inset, without extra space.
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47 } });
  for (const [hash, shot] of [
    ['#/', 'ios-legacy-home.png'],
    ['#/atlas', null],
    ['#/play/oceania/flashcards', null],
    ['#/g/elements', null],
    ['#/g/cars/level-1/names', 'ios-legacy-quiz.png'],
  ]) {
    await navigate(hash);
    const header = await cdp.eval(readHeader);
    if (!header?.solid || !header.clear || header.top !== 0 || header.padding !== 47) {
      throw new Error(`Header must use only the iPhone's 47px safe area on ${hash}: ${JSON.stringify(header)}`);
    }
    if (shot) await captureShot(shot);
  }
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0 } });
  console.log('SMOKE PASS: Headers use exactly the reported iPhone safe area');

  const legacyShell = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: "Object.defineProperty(navigator, 'standalone', { value: true })",
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 428, height: 926, deviceScaleFactor: 3, mobile: true });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } });
  await cdp.send('Page.reload');
  await sleep(650);
  for (const hash of ['#/', '#/atlas', '#/pack/level-1', '#/daily', '#/play/europe/map-locate', '#/g/elements']) {
    await navigate(hash);
    const controlsClear = await cdp.eval(`[...document.querySelectorAll('header button[aria-label]')].every(b => {
      const r = b.getBoundingClientRect();
      return r.top >= 79 && r.width >= 44 && r.height >= 44 && r.bottom < innerHeight;
    })`);
    if (!await cdp.eval(edgeOwnsSample) || !controlsClear || (await cdp.eval(readHeader))?.padding !== 79) {
      throw new Error('Legacy installed shell lost its edge sample or placed controls inside the reported blur on ' + hash);
    }
    if (hash === '#/') await captureShot('installed-home-428.png');
  }
  await navigate('#/');
  await cdp.eval(`document.querySelector('[aria-label="Open Settings"]').click()`);
  const chooseHeader = async (value) => {
    const deadline = Date.now() + 2000;
    while (!(await cdp.eval('!!document.querySelector("#settings-modal-title")'))) {
      if (Date.now() >= deadline) throw new Error('Settings did not mount');
      await sleep(20);
    }
    await cdp.eval(`(() => {
      const select = document.querySelector('select');
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(100);
  };
  await chooseHeader('compact');
  if ((await cdp.eval(readHeader)).padding !== 47) throw new Error('Compact header ignored the selected clearance');
  await chooseHeader('lower');
  await cdp.send('Page.reload');
  await sleep(650);
  if ((await cdp.eval(readHeader)).padding !== 91) throw new Error('Lower header preference lost after reload');
  await cdp.eval(`document.querySelector('[aria-label="Open Settings"]').click()`);
  await chooseHeader('auto');
  await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: legacyShell.identifier });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0 } });
  await cdp.send('Page.reload');
  await sleep(650);
  console.log('SMOKE PASS: Installed-shell geometry at 428px, top sample, touch targets and persisted header positions');

  const statusSurface = await cdp.eval(`(() => {
    const surface = document.querySelector('.status-bar-surface');
    if (!surface) return null;
    const style = getComputedStyle(surface);
    const rect = surface.getBoundingClientRect();
    return {
      fixed: style.position === 'fixed',
      passThrough: style.pointerEvents === 'none',
      solid: style.backgroundColor === getComputedStyle(document.documentElement).backgroundColor,
      fullWidth: rect.top === 0 && rect.left === 0 && rect.width === innerWidth,
      height: rect.height,
    };
  })()`);
  if (!statusSurface?.fixed || !statusSurface.passThrough || !statusSurface.solid || !statusSurface.fullWidth || statusSurface.height !== 12) {
    throw new Error(`The status-bar surface must cover the top edge without affecting layout: ${JSON.stringify(statusSurface)}`);
  }

  const quizHelpers = `
    const choices = () => [...document.querySelectorAll('[data-choice-code]')];
    const codes = () => choices().map(button => button.dataset.choiceCode);
    const target = () => document.querySelector('main img').src.split('/').pop().replace('.svg', '');
    const lives = () => Number(document.querySelector('[aria-label$=" lives left"]').ariaLabel.split(' ')[0]);
    const score = () => Number(document.querySelector('[data-quiz-score]').dataset.quizScore);
    const check = (condition, message) => { if (!condition) throw new Error(message); };
  `;

  // Atlas search input >= 16px (prevents iOS Safari auto-zoom)
  await navigate('#/play/all/atlas');
  const atlasFontSize = await cdp.eval(
    `parseFloat(getComputedStyle(document.querySelector('input[type="search"]')).fontSize)`,
  );
  if (!(atlasFontSize >= 16)) {
    throw new Error(`Atlas search font is ${atlasFontSize}px (expected at least 16px)`);
  }

  // Track-specific hubs verification
  await navigate('#/track/capitals');
  const capHubOk = await cdp.eval(`(() => {
    const t = document.body.innerText;
    return t.includes('Capitals Mastery') && t.includes('/ 8 stars');
  })()`);
  if (!capHubOk) throw new Error('Capitals hub missing independent Capitals Mastery / 8 stars');

  await navigate('#/track/geography');
  const geoHubOk = await cdp.eval(`(() => {
    const t = document.body.innerText;
    return t.includes('Geography Mastery') && t.includes('/ 8 stars');
  })()`);
  if (!geoHubOk) throw new Error('Geography hub missing independent Geography Mastery / 8 stars');
  console.log('SMOKE PASS: Independent Capitals & Geography hubs verified');

  // Wrong-answer immutability, feedback, heart loss, 50/50 slot, stage advance
  await navigate('#/play/level-1/four-countries');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const header = document.querySelector('header.sticky-header');
    check(header && getComputedStyle(header).position === 'sticky', 'Quiz header is not sticky');
    check(getComputedStyle(header).display === 'grid', 'Quiz header must use 3-column grid for dead-center counter');
    check(parseFloat(getComputedStyle(header).paddingTop) >= 10, 'Quiz header missing safe-area padding');
    for (const label of ['Exit Quiz', '50/50 hint', 'Open Settings']) {
      const r = header.querySelector('[aria-label="' + label + '"]').getBoundingClientRect();
      check(r.width >= 44 && r.height >= 44, 'Quiz header button too small: ' + label + ' ' + r.width + 'x' + r.height);
    }

    const before = choices();
    check(before.length === 4, 'Expected exactly four choices');
    const beforeCodes = codes();
    const slots = before.map(button => [button.offsetLeft, button.offsetTop]);
    const correct = before.find(button => button.dataset.choiceCode === target());
    const wrong = before.find(button => button !== correct);
    const hint = document.querySelector('[aria-label="50/50 hint"]');
    check(correct && wrong && hint && !hint.disabled, 'Missing answer or active 50/50 hint');
    const beforeLives = lives();
    wrong.click();
    await new Promise(resolve => requestAnimationFrame(resolve));

    const after = choices();
    check(JSON.stringify(codes()) === JSON.stringify(beforeCodes), 'Choice codes or order changed after wrong answer');
    check(after.every((button, i) => button === before[i] && button.offsetLeft === slots[i][0] && button.offsetTop === slots[i][1]), 'Choice DOM nodes or grid slots moved');
    check(wrong.dataset.choiceState === 'wrong', 'Tapped choice lacks wrong feedback');
    check(correct.dataset.choiceState === 'correct', 'Correct choice lacks correct feedback');
    check(after.filter(button => button.dataset.choiceState === 'dimmed').length === 2, 'Other choices did not dim');
    check(lives() === beforeLives - 1, 'Wrong answer must cost exactly one heart');
    check(header.querySelectorAll('.animate-heart-loss').length === 1, 'Exactly one heart should animate');
    check(document.querySelector('main [role="status"]').textContent.includes('Incorrect'), 'Wrong answer lacks heart-loss status');
    check(hint === document.querySelector('[aria-label="50/50 hint"]') && hint.disabled, '50/50 button remounted or left enabled');
    document.querySelector('[aria-label="Continue to next question"]').click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    check(choices().length === 4 && choices().every(button => button.dataset.choiceState === 'idle'), 'Stage tap did not safely advance');
    check(lives() === beforeLives - 1 && score() === 0, 'Stage tap accidentally answered next question');
  })()`);
  console.log('SMOKE PASS: Wrong-answer slots, grid header, heart loss, 50/50, stage advance');

  // Single-country Weak Spots
  await navigate('#/play/weak-spots/four-countries');
  await cdp.send('Page.reload');
  await sleep(850);
  await cdp.eval(`(() => {
    ${quizHelpers}
    check(document.querySelector('header').textContent.includes('1 / 1'), 'Weak Spots did not load 1 missed country');
    check(codes().length === 4 && new Set(codes()).size === 4 && codes().includes(target()), 'Single-country Weak Spots failed 4 unique choices');
    choices().find(button => button.dataset.choiceCode === target()).click();
  })()`);
  await sleep(550);
  const summaryHeader = await cdp.eval(`(() => {
    const header = document.querySelector('header.sticky-header');
    return header?.textContent.includes('Session Summary') && getComputedStyle(header).position === 'sticky';
  })()`);
  if (!summaryHeader) throw new Error('Expected sticky Session Summary header');
  await sleep(650);
  await captureShot('atlas-summary.png');
  const sharedText = await cdp.eval(`(async () => {
    let text = '';
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value) => { text = value; } } });
    try {
      document.querySelector('[data-share-result]').click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      return text;
    } finally {
      delete navigator.share;
      delete navigator.clipboard;
    }
  })()`);
  if (!sharedText.includes('1/1 correct · 100%')) throw new Error('Share result did not copy the actual round score');
  console.log('SMOKE PASS: Cold-loaded single-country Weak Spots, sticky summary, and clipboard score');

  // Rapid 15ms double-tap guard
  await navigate('#/play/level-1/four-countries');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    for (const firstCorrect of [false, true]) {
      const correct = choices().find(button => button.dataset.choiceCode === target());
      const wrong = choices().find(button => button !== correct);
      const [first, second] = firstCorrect ? [correct, wrong] : [wrong, correct];
      const beforeLives = lives();
      const beforeScore = score();
      first.click();
      await new Promise(resolve => setTimeout(resolve, 15));
      second.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      check(lives() === beforeLives - Number(!firstCorrect), 'Rapid taps deducted wrong hearts');
      check(score() === beforeScore + Number(firstCorrect), 'Rapid taps recorded wrong score');
      if (!firstCorrect) {
        document.querySelector('[aria-label="Continue to next question"]').click();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
  })()`);
  console.log('SMOKE PASS: 15ms double taps score only the first choice');

  await captureShot('quiz-feedback.png');
  // Blitz countdown preserves choice order
  await navigate('#/play/level-1/blitz-countries');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const before = codes();
    const time = () => Number(document.querySelector('[data-quiz-time]').dataset.quizTime);
    const beforeTime = time();
    await new Promise(resolve => setTimeout(resolve, 1500));
    check(time() < beforeTime, 'Blitz countdown did not tick');
    check(before.length === 4 && JSON.stringify(codes()) === JSON.stringify(before), 'Blitz timer tick reshuffled choices');
  })()`);
  console.log('SMOKE PASS: Blitz countdown preserves choice order');

  // Real pointer drag & 3D flip E2E on Flashcards
  await navigate('#/play/oceania/flashcards');
  const cardRect = await cdp.eval(`(() => {
    const el = document.querySelector('main [role="button"]');
    const r = el.getBoundingClientRect();
    return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
  })()`);
  // 1) Clean tap flips card in 3D
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cardRect.cx, y: cardRect.cy, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cardRect.cx, y: cardRect.cy, button: 'left', clickCount: 1 });
  await sleep(120);
  const flippedOk = await cdp.eval(`Boolean(document.querySelector('.flashcard-inner.is-flipped'))`);
  if (!flippedOk) throw new Error('Flashcard tap did not trigger 3D flip');

  // 2) Short slow drag (< 85px) snaps back without advancing card
  await cdp.drag(cardRect.cx, cardRect.cy, cardRect.cx + 42, cardRect.cy, 8, 25);
  await sleep(280);
  const stillCard1 = await cdp.eval(`document.querySelector('header').textContent.includes('1/14')`);
  if (!stillCard1) throw new Error('Short slow flashcard drag should snap back, not commit');

  // 3) Full right drag (> 85px) smoothly commits and advances cleanly unflipped to card 2/14
  await cdp.drag(cardRect.cx, cardRect.cy, cardRect.cx + 125, cardRect.cy, 6, 12, async () => {
    await sleep(60);
    if (!await cdp.eval(`document.querySelector('[data-swipe="know"] [data-hint="know"]')?.offsetHeight > 0`)) {
      throw new Error('Atlas right swipe did not show Know it');
    }
    await captureShot('atlas-swipe.png');
  });
  await sleep(360);
  const swipedToCard2 = await cdp.eval(`
    document.querySelector('header').textContent.includes('2/14') &&
    !document.querySelector('.flashcard-inner.is-flipped')
  `);
  if (!swipedToCard2) throw new Error('Right swipe did not commit and mount card 2/14 unflipped');
  console.log('SMOKE PASS: Flashcard 3D tap flip, short-drag snap-back, and right-swipe commit');

  // Locate on Map: responsive portrait viewBox, World 1x zero dot clutter, pin separation, pan-vs-tap, Reset Zoom
  await navigate('#/play/all/map-locate');
  await captureShot('world-locate.png');
  const worldMapCheck = await cdp.eval(`(() => {
    const svg = document.querySelector('main svg[aria-label$=" vector map"]');
    const vb = svg.getAttribute('viewBox').split(' ').map(Number);
    const rect = svg.getBoundingClientRect();
    const aspectDiff = Math.abs((vb[2] / vb[3]) - (rect.width / rect.height));
    const idlePinsAt1x = document.querySelectorAll('[data-microstate-pin]').length;
    return { aspectDiff, idlePinsAt1x };
  })()`);
  if (worldMapCheck.aspectDiff > 0.08) {
    throw new Error(`Map viewBox aspect did not match portrait container (diff=${worldMapCheck.aspectDiff})`);
  }
  if (worldMapCheck.idlePinsAt1x !== 0) {
    throw new Error(`World Locate at 1x zoom must have 0 idle microstate dots, got ${worldMapCheck.idlePinsAt1x}`);
  }
  console.log('SMOKE PASS: World Locate 1x has 0 cluttered dots and matches portrait container aspect');

  await navigate('#/play/asia/map-locate');
  await captureShot('asia-locate.png');

  await navigate('#/play/europe/map-locate');
  await captureShot('europe-locate.png');
  // Verify header counter is vertically aligned with Back button (<= 3px) & no pins collide (< 7px)
  const europeHeaderAndPins = await cdp.eval(`(() => {
    const back = document.querySelector('header button[aria-label="Exit Quiz"]').getBoundingClientRect();
    const counter = document.querySelector('header .tabular-nums span').getBoundingClientRect();
    const vDiff = Math.abs((back.top + back.height / 2) - (counter.top + counter.height / 2));
    const pins = [...document.querySelectorAll('[data-microstate-pin]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { code: el.dataset.microstatePin, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    let minPinDist = Infinity;
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        minPinDist = Math.min(minPinDist, Math.hypot(pins[j].x - pins[i].x, pins[j].y - pins[i].y));
      }
    }
    return { vDiff, pinCount: pins.length, minPinDist };
  })()`);
  if (europeHeaderAndPins.vDiff > 3.5) {
    throw new Error(`Quiz header counter is vertically misaligned by ${europeHeaderAndPins.vDiff.toFixed(1)}px`);
  }
  if (europeHeaderAndPins.minPinDist < 7) {
    throw new Error(`Overlapping European microstate pins detected (minDist=${europeHeaderAndPins.minPinDist.toFixed(1)}px)`);
  }
  console.log(
    `SMOKE PASS: Header dead-center (vDiff=${europeHeaderAndPins.vDiff.toFixed(1)}px) & ${europeHeaderAndPins.pinCount} separated Europe pins (minDist=${europeHeaderAndPins.minPinDist.toFixed(1)}px)`,
  );

  const mapCenter = await cdp.eval(`(() => {
    const svg = document.querySelector('main svg[aria-label$=" vector map"]');
    const r = svg.getBoundingClientRect();
    return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
  })()`);
  // Zoom in -> Reset zoom appears -> drag across map -> verify ZERO answers registered!
  await cdp.eval(`document.querySelector('[aria-label="Zoom in"]').click()`);
  await sleep(100);
  const hasResetZoom = await cdp.eval(`Boolean(document.querySelector('[aria-label="Reset zoom"]'))`);
  if (!hasResetZoom) throw new Error('Reset zoom button did not appear after zooming in');

  const livesBeforePan = await cdp.eval(`Number(document.querySelector('[aria-label$=" lives left"]').ariaLabel.split(' ')[0])`);
  await cdp.drag(mapCenter.cx - 30, mapCenter.cy, mapCenter.cx + 35, mapCenter.cy + 15, 6, 15);
  await sleep(180);
  const livesAfterPan = await cdp.eval(`Number(document.querySelector('[aria-label$=" lives left"]').ariaLabel.split(' ')[0])`);
  const toastAfterPan = await cdp.eval(`/That was |Correct · /.test(document.querySelector('main').textContent)`);
  if (livesAfterPan !== livesBeforePan || toastAfterPan) {
    throw new Error('Panning the map accidentally registered a country guess!');
  }

  // L-030: pinch, lift one finger, keep dragging -> zoom must not snap back to the pre-pinch scale.
  const pinchScale = await cdp.eval(`(async () => {
    const svg = document.querySelector('main svg[aria-label$=" vector map"]');
    const r = svg.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const fire = (type, id, x, y) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, isPrimary: id === 1, pointerType: 'touch' }));
    const scale = () => Number((svg.querySelector('g[transform*="scale("]').getAttribute('transform').match(/scale\\(([\\d.]+)\\)/) || [])[1]);
    const before = scale();
    fire('pointerdown', 1, cx - 20, cy); fire('pointerdown', 2, cx + 20, cy);
    fire('pointermove', 2, cx + 60, cy);
    fire('pointerup', 2, cx + 60, cy);
    fire('pointermove', 1, cx - 10, cy + 4);
    fire('pointerup', 1, cx - 10, cy + 4);
    await new Promise((done) => setTimeout(done, 120));
    return { before, after: scale() };
  })()`);
  if (!(pinchScale.after > pinchScale.before * 1.5)) {
    throw new Error(`Map zoom snapped back after lifting one pinch finger (${pinchScale.before} -> ${pinchScale.after})`);
  }
  console.log(`SMOKE PASS: Pinch then one-finger drag keeps zoom (${pinchScale.before} -> ${pinchScale.after})`);

  // Now cleanly tap a European microstate pin -> must register!
  await cdp.eval(`document.querySelector('[aria-label="Reset zoom"]').click()`);
  await sleep(240);
  const pin = await cdp.eval(`(() => {
    const targets = document.querySelectorAll('[data-microstate-pin]');
    for (const target of targets) {
      const rect = target.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      if (document.elementFromPoint(x, y)?.closest('[data-microstate-pin]') === target) return { x, y };
    }
    throw new Error('No tappable microstate pin found');
  })()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...pin, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pin, button: 'left', clickCount: 1 });
  await sleep(100);
  const pinTapped = await cdp.eval(`/That was |Correct · /.test(document.querySelector('main').textContent)`);
  if (!pinTapped) throw new Error('Clean tap on European microstate pin failed to register');
  console.log('SMOKE PASS: Map pan-vs-tap suppression, Reset Zoom, and microstate tap verified');

  // ===== Blandified games =====
  await navigate('#/');
  await captureShot('blandified-home-dark.png');
  // Mastery Overview sheet (28-day heatmap + 4-game breakdown + direct game jump)
  await cdp.eval(`document.querySelector('[data-mastery-pill]').click()`);
  await sleep(250);
  const statsOk = await cdp.eval(`(() => {
    const sheet = document.querySelector('[data-stats-sheet]');
    if (!sheet) return null;
    const days = sheet.querySelectorAll('[data-heatmap-day]').length;
    return { title: sheet.querySelector('#stats-sheet-title')?.textContent, days, text: sheet.textContent };
  })()`);
  if (!statsOk || statsOk.title !== 'Mastery Overview' || statsOk.days !== 28 || !statsOk.text.includes('Atlas')) {
    throw new Error('Mastery Overview sheet failed to render: ' + JSON.stringify(statsOk));
  }
  await captureShot('stats-sheet.png');
  const statsGrabber = await cdp.eval(`(() => {
    const g = document.querySelector('[data-stats-grabber]');
    if (!g) return null;
    const r = g.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);
  if (!statsGrabber) throw new Error('Mastery Overview sheet missing mobile swipe-down grabber');
  await cdp.drag(statsGrabber.x, statsGrabber.y, statsGrabber.x, statsGrabber.y + 150, 8, 12);
  await sleep(260);
  if (!(await cdp.eval(`document.querySelector('[data-stats-sheet]') === null`))) {
    throw new Error('Mastery Overview sheet did not dismiss on swipe down');
  }
  console.log('SMOKE PASS: Mastery Overview sheet renders 4 games, 28-day heatmap, and swipe-down dismiss');
  await smokeDaily(cdp, captureShot, sleep);
  const homeOk = await cdp.eval(`(() => {
    const cards = [...document.querySelectorAll('[data-game-card]')].map(c => c.dataset.gameCard);
    return cards.join(',') === 'atlas,elements,monuments,cars';
  })()`);
  if (!homeOk) throw new Error('Blandified home must list Atlas, Elements, Monuments, Cars');
  await cdp.eval(`document.querySelector('[data-game-card="atlas"]').click()`);
  await sleep(300);
  if (!(await cdp.eval(`location.hash === '#/atlas' && document.body.innerText.includes('Mastered')`))) {
    throw new Error('Atlas card did not open Atlas home');
  }
  await cdp.eval(`document.querySelector('button[aria-label="Back to Blandified"]').click()`);
  await sleep(300);
  if (!(await cdp.eval(`location.hash === '#/' || location.hash === ''`))) throw new Error('Atlas back did not return to Blandified');
  console.log('SMOKE PASS: Blandified home lists 4 games and Atlas round-trips');

  // ===== Continue-where-you-left-off banner + Haptics setting =====
  await navigate('#/play/level-1/four-countries');
  await sleep(300);
  await navigate('#/');
  await sleep(300);
  const resumeInfo = await cdp.eval(`(() => {
    const banner = document.querySelector('[data-resume-banner]');
    if (!banner) return null;
    return banner.innerText.replace(/\\s+/g, ' ').trim();
  })()`);
  if (!resumeInfo || !/Continue/i.test(resumeInfo) || !/Level 1/.test(resumeInfo)) {
    throw new Error('Continue banner did not show the last session: ' + JSON.stringify(resumeInfo));
  }
  await navigate('#/g/elements/all/reference');
  await navigate('#/');
  await cdp.eval(`document.querySelector('[data-resume-banner] button').click()`);
  await sleep(200);
  if (!(await cdp.eval(`location.hash === '#/play/level-1/four-countries'`))) {
    throw new Error('Continue failed to reopen the last playable mode after browsing a reference');
  }
  await navigate('#/');
  await cdp.eval(`document.querySelector('[aria-label="Dismiss continue shortcut"]').click()`);
  await sleep(250);
  const resumedGone = await cdp.eval(`document.querySelector('[data-resume-banner]') === null`);
  if (!resumedGone) throw new Error('Continue banner did not dismiss');
  await cdp.eval(`(() => {
    const settings = document.querySelector('button[aria-label="Open Settings"]');
    settings.focus();
    settings.click();
  })()`);
  await sleep(250);
  const hapticsRow = await cdp.eval(`(() => {
    const rows = [...document.querySelectorAll('[role="switch"]')];
    const row = rows.find(r => /Haptics/.test(r.innerText));
    return row ? { checked: row.getAttribute('aria-checked'), count: rows.length } : null;
  })()`);
  if (!hapticsRow) throw new Error('Haptics toggle missing from Settings');
  if (!await cdp.eval(`[...document.querySelectorAll('[role=dialog] section.surface-static h3')].map(h => h.textContent.trim()).join('|') === 'Appearance & Study|Backup & Sync|Danger Zone'`)) {
    throw new Error('Missing grouped settings');
  }
  await captureShot('settings-dark.png');
  const focusWrapped = await cdp.eval(`(() => {
    const close = document.querySelector('button[aria-label="Close Settings"]');
    if (document.activeElement !== close) return false;
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    return document.activeElement.textContent.includes('Reset All');
  })()`);
  if (!focusWrapped) throw new Error('Settings did not wrap reverse Tab to its last control');
  await captureShot('settings.png');
  await cdp.eval(`document.querySelector('button[aria-label="Close Settings"]').click()`);
  await sleep(200);
  if (!(await cdp.eval(`document.activeElement.getAttribute('aria-label') === 'Open Settings'`))) {
    throw new Error('Closing Settings did not restore focus to its opener');
  }
  console.log(`SMOKE PASS: Continue banner shows/dismisses and Haptics switch exists (${hapticsRow.checked})`);

  const gameQuizHelpers = `
    const check = (c, m) => { if (!c) throw new Error(m); };
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const choices = () => [...document.querySelectorAll('[data-choice]')];
    const score = () => Number(document.querySelector('[data-quiz-score]').dataset.quizScore);
    const lives = () => Number(document.querySelector('[aria-label$=" lives left"]').ariaLabel.split(' ')[0]);
  `;
  for (const [game, mode, shot] of [
    ['elements', 'names', 'elements-names.png'],
    ['elements', 'symbols', null],
    ['elements', 'atomic-numbers', null],
    ['elements', 'from-numbers', null],
    ['monuments', 'names', 'monuments-names.png'],
    ['monuments', 'photos', 'monuments-photos.png'],
    ['monuments', 'countries', null],
    ['cars', 'names', 'cars-names.png'],
    ['cars', 'logos', 'cars-logos.png'],
    ['cars', 'countries', null],
  ]) {
    await navigate(`#/g/${game}/level-1/${mode}`);
    await sleep(250);
    if (shot) await captureShot(shot);
    await cdp.eval(`(async () => {
      ${gameQuizHelpers}
      for (let q = 0; q < 6; q++) {
        const c = choices();
        check(c.length === 4, '${game}/${mode}: expected 4 choices, got ' + c.length);
        const labels = c.map(b => b.getAttribute('aria-label').replace(/^Choice \\d+: /, ''));
        check(new Set(labels).size === 4, '${game}/${mode}: duplicate answers ' + labels.join('|'));
        check(c.filter(b => b.dataset.correct === 'true').length === 1, '${game}/${mode}: need exactly one correct choice');
        const before = score();
        c.find(b => b.dataset.correct === 'true').click();
        await wait(40);
        check(score() === before + 1, '${game}/${mode}: correct tap did not score');
        if (q === 0) {
          const advance = document.querySelector('[aria-label="Continue to next question"]');
          advance.click();
          advance.click();
          await wait(60);
          check(document.querySelector('[data-quiz-counter]').innerText.startsWith('2 /'), 'Feedback did not skip immediately');
        }
        await wait(620);
        check(document.querySelector('[data-quiz-counter]').innerText.startsWith((q + 2) + ' /'), 'Feedback advanced twice');
      }
      const l = lives();
      choices().find(b => b.dataset.correct !== 'true').click();
      await wait(60);
      check(lives() === l - 1, '${game}/${mode}: wrong tap did not cost a life');
      check(document.querySelectorAll('header .animate-heart-loss').length === 1, '${game}/${mode}: wrong tap missing heart-loss animation');
      check(/It's /.test(document.querySelector('main').innerText), '${game}/${mode}: wrong answer did not reveal the right one');
      check(document.querySelector('[data-correct="true"]').className.includes('success-soft'), 'correct choice not highlighted green');
    })()`);
    console.log(`SMOKE PASS: ${game}/${mode} scoring, unique choices, wrong-answer feedback`);
  }

  // Elements: locate on the periodic table
  await navigate('#/g/elements/level-1/locate');
  await sleep(250);
  await captureShot('elements-locate.png');
  const locateOk = await cdp.eval(`(async () => {
    ${gameQuizHelpers}
    const cells = document.querySelectorAll('[data-periodic-table] [data-el]');
    check(cells.length === 118, 'periodic table must render 118 cells, got ' + cells.length);
    const name = document.querySelector('main').innerText.split('\\n').map(s => s.trim()).filter(Boolean)[1];
    const cell = [...cells].find(b => b.getAttribute('aria-label') === name);
    check(cell, 'no cell for ' + name);
    const r = cell.getBoundingClientRect();
    check(r.width >= 16 && r.right <= innerWidth, 'cells too small or off-screen: ' + r.width);
    check([...cells].filter(b => b.disabled).every(b => {
      const style = getComputedStyle(b);
      return style.opacity === '0.4' && parseFloat(style.borderWidth) > 0;
    }), 'Non-pack elements need a 40% opacity border');
    const heights = [...cells].map(b => b.getBoundingClientRect().height);
    check(Math.min(...heights) >= 16 && Math.max(...heights) - Math.min(...heights) < 1.5, 'periodic table rows collapsed or uneven: ' + Math.min(...heights) + '..' + Math.max(...heights));
    cell.click();
    await wait(40);
    return score() === 1;
  })()`);
  if (!locateOk) throw new Error('Locate on Table: tapping the right cell did not score');
  console.log('SMOKE PASS: Elements locate-on-table scores a correct tap');

  // Reference views open a detail sheet
  await navigate('#/g/elements/all/reference');
  await sleep(250);
  await captureShot('elements-table.png');
  await cdp.eval(`document.querySelector('[data-periodic-table] [data-el="fe"]').click()`);
  await sleep(320);
  await captureShot('elements-detail.png');
  if (!(await cdp.eval(`document.querySelector('[role="dialog"]')?.innerText.includes('55.845')`))) {
    throw new Error('Iron detail sheet missing atomic mass');
  }
  // Swipe-down dismiss: a short pull must snap back, a long one must close.
  const grabberPoint = () => cdp.eval(`(() => {
    const el = document.querySelector('[data-sheet-grabber]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  const grabber = await grabberPoint();
  if (!grabber) throw new Error('Detail sheet has no drag grabber on mobile');
  for (const [distance, end] of [[30, 'touchEnd'], [130, 'touchCancel']]) {
    const start = await grabberPoint();
    await cdp.pullSheet(start.x, start.y, distance, end);
    await sleep(270);
    const snappedBack = await grabberPoint();
    if (!snappedBack || Math.abs(snappedBack.y - grabber.y) >= 2) {
      throw new Error(`Detail sheet failed to snap back after ${distance}px ${end}`);
    }
  }
  const start = await grabberPoint();
  await cdp.pullSheet(start.x, start.y, 180);
  await sleep(260);
  if (await cdp.eval(`Boolean(document.querySelector('[role="dialog"]'))`)) {
    throw new Error('A long swipe down should dismiss the detail sheet');
  }
  await cdp.eval(`document.querySelector('[data-periodic-table] [data-el="fe"]')?.click()`);
  await sleep(300);
  await cdp.eval(`document.querySelector('[role="dialog"] button[aria-label="Close"]').click()`);
  await sleep(150);
  console.log('SMOKE PASS: Detail sheet snaps back on short and cancelled pulls and dismisses on a long touch swipe');
  const elementSearch = await cdp.eval(`(async () => {
    const input = document.querySelector('[aria-label="Find an element"]');
    const type = async (value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(resolve => requestAnimationFrame(resolve));
    };
    await type('not an element');
    if (!document.querySelector('[role="status"]')?.textContent.includes('No matching elements')) return 'empty state';
    for (const query of ['iron', 'Fe', '26']) {
      await type(query);
      if (![...document.querySelectorAll('main li button')].some(b => b.textContent.includes('Iron'))) return query;
    }
    return 'ok';
  })()`);
  if (elementSearch !== 'ok') throw new Error('Element lookup failed for: ' + elementSearch);
  await captureShot('elements-search.png');
  console.log('SMOKE PASS: Element lookup by name, symbol and atomic number');
  await navigate('#/g/monuments/all/reference');
  await sleep(500);
  await captureShot('monuments-gallery.png');
  await navigate('#/g/cars/all/reference');
  await sleep(250);
  await captureShot('cars-list.png');
  console.log('SMOKE PASS: Reference views render and open details');

  // Flashcards flip and rate
  await navigate('#/g/monuments/level-1/flashcards');
  await sleep(250);
  const flashOk = await cdp.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const card = () => document.querySelector('[data-flashcard-flipped]');
    card().querySelector('button').click();
    await wait(60);
    if (card().dataset.flashcardFlipped !== 'true') return 'did not flip';
    const credit = card().querySelector('a[href]');
    if (!credit || credit.closest('button')) return 'photo credit link cannot be activated independently';
    [...document.querySelectorAll('button')].find(b => b.textContent.includes('Got it')).click();
    await wait(60);
    return document.querySelector('header').innerText.includes('2 /') ? 'ok' : 'did not advance';
  })()`);
  if (flashOk !== 'ok') throw new Error('Game flashcards: ' + flashOk);
  console.log('SMOKE PASS: Game flashcards flip, rate and advance');

  // Progress persists across reload and shows on the home card
  await sleep(400);
  await cdp.send('Page.navigate', { url: BASE_URL });
  await sleep(1200);
  const persisted = await cdp.eval(`(() => {
    const t = (id) => document.querySelector('[data-game-card="' + id + '"]').innerText;
    return [t('elements'), t('monuments'), t('cars')];
  })()`);
  for (const text of persisted) {
    if (/\n0\//.test(text) || !/[1-9]\d*\/\d+/.test(text)) {
      throw new Error('Game progress did not persist after reload: ' + JSON.stringify(persisted));
    }
  }
  console.log('SMOKE PASS: Game progress persists after reload', JSON.stringify(persisted.map((t) => t.split('\n').pop())));

  // Light Mode + Territories toggle E2E
  await navigate('#/atlas');
  await captureShot('home-dark.png');
  const lightAndTerritoriesOk = await cdp.eval(`(async () => {
    document.querySelector('button[aria-label="Open Settings"]')?.click();
    await new Promise(r => setTimeout(r, 150));
    const lightBtn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Light');
    lightBtn?.click();
    await new Promise(r => setTimeout(r, 100));
    const switches = [...document.querySelectorAll('[role="switch"]')];
    switches[0]?.click(); // Include Territories (+35)
    await new Promise(r => setTimeout(r, 120));
    document.querySelector('button[aria-label="Close Settings"]')?.click();
    await new Promise(r => setTimeout(r, 150));
    return document.documentElement.classList.contains('light') && document.body.innerText.includes('/ 230 Mastered');
  })()`);
  if (!lightAndTerritoriesOk) {
    throw new Error('Light mode or Territories toggle (195 -> 230) failed');
  }
  console.log('SMOKE PASS: Light Mode + Territories toggle (195 -> 230) verified');
  await navigate('#/');
  const lightHeader = await cdp.eval(readHeader);
  if (!lightHeader?.solid || !lightHeader.clear) throw new Error('Light mode header must stay solid and filter-free');
  const resumeTitleFits = await cdp.eval(`(() => {
    const title = document.querySelector('[data-resume-title]');
    return title?.textContent.includes('Flashcards') && title.scrollWidth <= title.clientWidth;
  })()`);
  if (!resumeTitleFits) throw new Error('The last mode label must fit on the phone-width home screen');
  await captureShot('blandified-home-light.png');
  await navigate('#/g/elements/all/reference');
  await captureShot('elements-table-light.png');
  await navigate('#/g/cars/level-1/names');
  await captureShot('cars-names-light.png');

  await smokeFlashcards(cdp, navigate, captureShot);
  await checkQuizComfort(cdp, navigate);
  await checkReferenceTools(cdp, navigate);
  await navigate('#/g/elements/all/reference');
  await cdp.eval(`(() => {
    const category = document.querySelector('[aria-label="Element category"]');
    category.value = 'noble-gas';
    category.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(250);
  await captureShot('elements-category-light.png');
  await cdp.eval(`document.querySelector('main li button').click()`);
  await sleep(400);
  await captureShot('elements-detail-light.png');
  await navigate('#/g/elements/all');
  if (await cdp.eval(`[...document.querySelectorAll('[data-mode]')].some(el => el.getBoundingClientRect().bottom > innerHeight)`)) {
    throw new Error('Elements mode labels fell below the phone viewport');
  }
  await captureShot('elements-hub-light.png');
  await navigate('#/pack/level-1');
  await captureShot('pack-light.png');

  await navigate('#/play/all/atlas');
  await cdp.eval('scrollTo(0, 500)');
  await sleep(350);
  await captureShot('reference-scroll.png');
  await cdp.eval(`document.querySelector('[aria-label="Back to top"]').click()`);
  await sleep(750);
  if (await cdp.eval('scrollY !== 0')) throw new Error('Reference failed to scroll to top');

  await navigate('#/');
  const settings = async () => {
    await cdp.eval(`document.querySelector('[aria-label="Open Settings"]').click()`);
    await sleep(350);
  };
  await settings();
  await cdp.eval(`(() => {
    const pace = document.querySelector('[aria-label="Quiz pace"]');
    if (pace.value !== 'normal') throw new Error('Wrong default pace');
    pace.value = 'fast';
    pace.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[aria-label="Check for update"]').click();
  })()`);
  await sleep(1200);
  if (!(await cdp.eval("document.body.innerText.includes('Up to date')"))) throw new Error('Update check failed');
  await captureShot('settings-fast.png');
  await cdp.eval(`document.querySelector('[role=dialog] section:last-of-type').scrollIntoView({block:'end'})`);
  await sleep(180);
  await captureShot('settings-backup-light.png');
  await cdp.eval(`document.querySelector('[aria-label="Close Settings"]').click()`);
  if (!(await cdp.eval('Boolean(navigator.serviceWorker.controller)'))) {
    throw new Error('Service worker did not take control before offline reload');
  }
  await navigate('#/g/monuments/all/names');
  const offlineStart = cdp.events.length;
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await cdp.send('Page.reload');
  await sleep(850);
  const photoLoaded = await cdp.eval(`(() => {
    const photo = document.querySelector('main img');
    return navigator.onLine === false && Boolean(photo?.complete && photo.naturalWidth > 0);
  })()`);
  const offlineResponses = cdp.events.slice(offlineStart).filter(e => e.method === 'Network.responseReceived');
  if (!photoLoaded || !offlineResponses.some(e => e.params.type === 'Document' && e.params.response.fromServiceWorker)) {
    throw new Error('The service worker did not restore a playable photo round offline');
  }
  console.log('SMOKE PASS: Offline cold launch via service worker loads a photo round');

  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await cdp.eval(`(() => {
    window.routeFlashes = 0;
    new MutationObserver(() => {
      if (document.querySelector('main[aria-busy=true]')) window.routeFlashes++;
    }).observe(document.getElementById('root'), { childList: true, subtree: true });
  })()`);
  for (const [route, selector] of [
    ['#/daily', '[data-daily-quiz]'],
    ['#/play/all/four-countries', '[data-choice-code]'],
    ['#/play/all/flashcards', '.flashcard-inner'],
    ['#/play/all/atlas', 'input[type=search]'],
    ['#/g/cars/all/names', '[data-choice]'],
    ['#/g/cars/all/flashcards', '[data-game-flashcards]'],
    ['#/g/cars/all/reference', '[data-game-reference]'],
    ['#/', '[data-blandified-home]'],
  ]) {
    await navigate(route);
    if (!(await cdp.eval(`!!document.querySelector('${selector}')`))) throw new Error('Offline route failed ' + route);
    if (route.includes('/cars/')) {
      const ok = await cdp.eval(`(async () => {
        const logos = [...document.querySelectorAll('img[src*="/logos/"]')];
        if (!logos.length || (location.hash.endsWith('/reference') && logos.some(i => i.loading !== 'lazy' || i.decoding !== 'async'))) return false;
        await logos[0].decode();
        return logos[0].naturalWidth > 0;
      })()`);
      if (!ok) throw new Error('Missing offline logo or lazy thumbnail on ' + route);
    }
  }
  await settings();
  if (!(await cdp.eval(`document.querySelector('[aria-label="Quiz pace"]').value === 'fast' &&
      document.querySelector('[aria-label="Check for update"]').innerText === 'Offline'`))) {
    throw new Error('Fast pace or offline status lost after reload');
  }
  if (await cdp.eval(`window.routeFlashes || getComputedStyle(document.querySelector('.view-enter')).animationName !== 'none'`)) {
    throw new Error('Offline transition flashed loading state or ignored Reduce Motion');
  }
  const failures = cdp.events.slice(offlineStart).filter(e => e.method === 'Network.loadingFailed' && !e.params.canceled);
  if (failures.length) throw new Error('Offline network failures ' + JSON.stringify(failures));
  console.log('SMOKE PASS: Lazy offline routes, scroll to top, pace persistence and manual update status');

  // Zero console errors, zero uncaught exceptions, zero HTTP >= 400
  const external = cdp.events.filter(e => e.method === 'Network.requestWillBeSent' &&
    /^https?:/.test(e.params.request.url) && !e.params.request.url.startsWith(BASE_URL));
  if (external.length) throw new Error('Unexpected network requests: ' + external.map(e => e.params.request.url).join(', '));
  const pageErrors = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
  const consoleErrors = cdp.events.filter(
    (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error',
  );
  const failedHttp = cdp.events.filter(
    (e) =>
      e.method === 'Network.responseReceived' &&
      e.params?.response?.status >= 400,
  );

  if (pageErrors.length > 0) {
    throw new Error(`Uncaught page errors: ${JSON.stringify(pageErrors.map((e) => e.params))}`);
  }
  if (consoleErrors.length > 0) {
    throw new Error(`Console errors: ${JSON.stringify(consoleErrors.map((e) => e.params))}`);
  }
  if (failedHttp.length > 0) {
    throw new Error(
      `Failed HTTP requests: ${JSON.stringify(failedHttp.map((e) => ({ url: e.params.response.url, status: e.params.response.status })))}`,
    );
  }

  console.log('SMOKE PASS: Zero console errors, zero uncaught exceptions, zero HTTP 4xx/5xx responses.');
  cdp.close();
} finally {
  if (browserProc?.pid) {
    try {
      process.kill(browserProc.pid);
    } catch {
      // already exited
    }
  }
  if (previewProc?.pid) {
    try {
      process.kill(previewProc.pid);
    } catch {
      // already exited
    }
  }
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore Windows temp lock
  }
}
