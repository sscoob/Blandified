import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}/Blandified/`;
const CDP_PORT = 9229;

function findBrowser() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  ];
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
      throw new Error(`Page eval exception: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

async function sleep(ms) {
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
  // Start Vite preview of the production build
  previewProc = spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  await waitForUrl(BASE_URL);
  console.log(`Preview server up at ${BASE_URL} (PID ${previewProc.pid})`);

  // Launch headless browser with CDP
  browserProc = spawn(
    browserBin,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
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

  // Explicitly test default motion mode (not reduced)
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });

  const routesToTest = [
    { name: 'Home', hash: '#/' },
    { name: 'Level 1 Pack', hash: '#/pack/level-1' },
    { name: '4 Countries Quiz', hash: '#/play/level-1/four-countries', zeroScroll: true },
    { name: '4 Flags Quiz', hash: '#/play/level-1/four-flags', zeroScroll: true },
    { name: 'Six Choices Quiz', hash: '#/play/europe/six-choices', zeroScroll: true },
    { name: '1 Min Blitz', hash: '#/play/level-1/blitz-countries', zeroScroll: true },
    { name: 'Map Identify', hash: '#/play/europe/map-identify', zeroScroll: true },
    { name: 'Locate on Map', hash: '#/play/europe/map-locate', zeroScroll: true },
    { name: 'Capitals Quiz', hash: '#/play/asia/capitals', zeroScroll: true },
    { name: 'Capitals Reverse', hash: '#/play/asia/capitals-reverse', zeroScroll: true },
    { name: 'Flashcards', hash: '#/play/oceania/flashcards', zeroScroll: true },
    { name: 'Reference Atlas', hash: '#/play/all/atlas' },
  ];

  await cdp.send('Page.navigate', { url: BASE_URL });
  await sleep(900);

  for (const r of routesToTest) {
    await cdp.eval(`window.location.hash = ${JSON.stringify(r.hash)}`);
    await sleep(450);

    const metrics = await cdp.eval(`(() => {
      const imgs = [...document.querySelectorAll('img')];
      const brokenImgs = imgs.filter(img => img.complete && img.naturalWidth === 0).map(i => i.src);
      const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
      const scrollY = document.documentElement.scrollHeight;
      const svgs = document.querySelectorAll('svg').length;
      const microPins = document.querySelectorAll('[data-microstate-pin]').length;
      const invalidPaths = [...document.querySelectorAll('svg path[d]')].filter(path => /NaN|Infinity/.test(path.getAttribute('d'))).length;
      const textLen = (document.body.innerText || '').trim().length;
      return { brokenImgs, overflowX, scrollY, innerHeight: window.innerHeight, svgs, microPins, invalidPaths, textLen };
    })()`);

    if (metrics.textLen < 10) {
      throw new Error(`Route "${r.name}" rendered blank text!`);
    }
    if (metrics.brokenImgs.length > 0) {
      throw new Error(`Route "${r.name}" has broken images: ${metrics.brokenImgs.join(', ')}`);
    }
    if (metrics.overflowX) {
      throw new Error(`Route "${r.name}" has horizontal overflow on 390px iPhone viewport`);
    }
    if (r.zeroScroll && metrics.scrollY > metrics.innerHeight + 2) {
      throw new Error(
        `Route "${r.name}" exceeded zero-scroll 100dvh (${metrics.scrollY}px > ${metrics.innerHeight}px)`,
      );
    }
    if (r.hash.includes('map-locate') && metrics.microPins === 0) {
      throw new Error(`Locate on Map rendered 0 microstate pins in Europe!`);
    }
    if (metrics.invalidPaths) throw new Error(`Route "${r.name}" rendered invalid SVG path data`);
    console.log(
      `SMOKE PASS: ${r.name.padEnd(18)} | text=${metrics.textLen} | svgs=${metrics.svgs} | pins=${metrics.microPins} | height=${metrics.scrollY}/${metrics.innerHeight}`,
    );
  }

  const navigate = async (hash) => {
    await cdp.eval(`window.location.hash = ${JSON.stringify(hash)}`);
    await sleep(400);
  };
  const quizHelpers = `
    const choices = () => [...document.querySelectorAll('[data-choice-code]')];
    const codes = () => choices().map(button => button.dataset.choiceCode);
    const target = () => document.querySelector('main img').src.split('/').pop().replace('.svg', '');
    const lives = () => Number(document.querySelector('[aria-label$=" lives left"]').ariaLabel.split(' ')[0]);
    const score = () => Number(document.querySelector('[data-quiz-score]').dataset.quizScore);
    const check = (condition, message) => { if (!condition) throw new Error(message); };
  `;

  const atlasFontSize = await cdp.eval(`parseFloat(getComputedStyle(document.querySelector('input[type="search"]')).fontSize)`);
  if (!(atlasFontSize >= 16)) throw new Error(`Atlas search font is ${atlasFontSize}px (expected at least 16px)`);

  await navigate('#/play/level-1/four-countries');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const header = document.querySelector('header.sticky-header');
    check(header && getComputedStyle(header).position === 'sticky', 'Quiz header is not sticky');
    check(parseFloat(getComputedStyle(header).paddingTop) >= 10, 'Quiz header is missing safe-area padding');
    check(document.querySelector('meta[name="viewport"]').content.includes('viewport-fit=cover'), 'Missing viewport-fit=cover');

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
    check(JSON.stringify(codes()) === JSON.stringify(beforeCodes), 'Choice codes or order changed after a wrong answer');
    check(after.every((button, i) => button === before[i] && button.offsetLeft === slots[i][0] && button.offsetTop === slots[i][1]), 'Choice DOM nodes or grid slots moved');
    check(wrong.dataset.choiceState === 'wrong', 'Tapped choice lacks wrong feedback');
    check(correct.dataset.choiceState === 'correct', 'Correct choice lacks correct feedback');
    check(after.filter(button => button.dataset.choiceState === 'dimmed').length === 2, 'Other choices did not dim');
    check(lives() === beforeLives - 1, 'Wrong answer must cost exactly one heart');
    check(header.querySelectorAll('.animate-heart-loss').length === 1, 'Exactly one heart should animate');
    check(document.querySelector('main [role="status"]').textContent.includes('Incorrect -1'), 'Wrong answer lacks heart-loss status');
    check(hint === document.querySelector('[aria-label="50/50 hint"]') && hint.disabled, '50/50 button was remounted or left enabled');
    document.querySelector('[aria-label="Continue to next question"]').click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    check(choices().length === 4 && choices().every(button => button.dataset.choiceState === 'idle'), 'Stage tap did not safely advance');
    check(lives() === beforeLives - 1 && score() === 0, 'Stage tap accidentally answered the next question');
  })()`);
  console.log('SMOKE PASS: Wrong-answer slots, feedback, heart loss, 50/50, stage advance, sticky header, and Atlas search font');

  // The previous test recorded exactly one missed country in this fresh browser profile.
  await navigate('#/play/weak-spots/four-countries');
  await cdp.eval(`(() => {
    ${quizHelpers}
    check(document.querySelector('header').textContent.includes('1 / 1'), 'Weak Spots did not load exactly one missed country');
    check(codes().length === 4 && new Set(codes()).size === 4 && codes().includes(target()), 'Single-country Weak Spots did not render four unique choices including its target');
    choices().find(button => button.dataset.choiceCode === target()).click();
  })()`);
  await sleep(550);
  const summaryHeader = await cdp.eval(`(() => {
    const header = document.querySelector('header.sticky-header');
    return header?.textContent.includes('Session Summary') && getComputedStyle(header).position === 'sticky';
  })()`);
  if (!summaryHeader) throw new Error('Expected a sticky Session Summary header after the Weak Spots answer');
  console.log('SMOKE PASS: Four unique choices in one-country Weak Spots and sticky Session Summary');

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
      check(lives() === beforeLives - Number(!firstCorrect), 'Rapid taps deducted the wrong number of hearts');
      check(score() === beforeScore + Number(firstCorrect), 'Rapid taps recorded the wrong score');
      if (!firstCorrect) {
        document.querySelector('[aria-label="Continue to next question"]').click();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
  })()`);
  console.log('SMOKE PASS: 15ms double taps score only the first choice');

  await navigate('#/play/level-1/blitz-countries');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const before = codes();
    const time = () => Number(document.querySelector('[data-quiz-time]').dataset.quizTime);
    const beforeTime = time();
    await new Promise(resolve => setTimeout(resolve, 1500));
    check(time() < beforeTime, 'Blitz countdown did not tick');
    check(before.length === 4 && JSON.stringify(codes()) === JSON.stringify(before), 'Blitz timer tick reshuffled choices');
    check(score() === 0 && choices().every(button => button.dataset.choiceState === 'idle'), 'A stale answer advanced into Blitz');
  })()`);
  console.log('SMOKE PASS: Blitz countdown preserves choice order');

  await navigate('#/play/level-1/four-flags');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const beforeTarget = document.querySelector('main h2').textContent;
    choices().find(button => button.ariaLabel === beforeTarget).click();
    const deadline = performance.now() + 2000;
    let sawNextQuestion = false;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      sawNextQuestion ||= document.querySelector('main h2').textContent !== beforeTarget;
      const flags = choices().map(button => button.querySelector('img'));
      const visible = flags.filter(flag => getComputedStyle(flag).visibility === 'visible');
      check(visible.every(flag => flag.complete && flag.naturalWidth > 0), 'Visible flag answer painted before loading');
      if (sawNextQuestion && visible.length === 4) return;
    } while (performance.now() < deadline);
    throw new Error('Four Flags did not advance to a visible second question');
  })()`);
  console.log('SMOKE PASS: Four Flags transition never paints an unloaded flag card');

  await navigate('#/play/europe/map-locate');
  const pin = await cdp.eval(`(() => {
    const targets = document.querySelectorAll('[data-microstate-pin]');
    for (const target of targets) {
      const rect = target.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      if (document.elementFromPoint(x, y)?.closest('[data-microstate-pin]') === target) return { x, y };
    }
    throw new Error('No tappable microstate center found');
  })()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...pin, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pin, button: 'left', clickCount: 1 });
  await cdp.eval(`(() => {
    const main = document.querySelector('main');
    if (!/That was |Correct · /.test(main.textContent)) throw new Error('Microstate pointer tap failed to register');
  })()`);
  await sleep(1150);

  await navigate('#/play/europe/map-identify');
  await cdp.eval(`(async () => {
    ${quizHelpers}
    const map = () => document.querySelector('main svg[aria-label$=" vector map"] > g');
    const zoom = () => Number(map().getAttribute('transform').split('scale(')[1].split(')')[0]);
    document.querySelector('[aria-label="Zoom in"]').click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    check(zoom() > 1, 'Map zoom control did not change scale');
    choices()[0].click();
    await new Promise(resolve => setTimeout(resolve, 1150));
    check(zoom() === 1 && choices().every(button => button.dataset.choiceState === 'idle'), 'Pan and zoom did not reset for the next map question');
  })()`);
  console.log('SMOKE PASS: Microstate pointer tap and same-region per-question zoom reset');

  // Interactive test: open Settings modal, toggle Light mode and Territories, verify 230 count
  await cdp.eval(`window.location.hash = '#/'`);
  await sleep(400);
  const territoryCheck = await cdp.eval(`(async () => {
    document.querySelector('button[aria-label="Open Settings"]')?.click();
    await new Promise(r => setTimeout(r, 150));
    const switches = [...document.querySelectorAll('[role="switch"]')];
    switches[0]?.click(); // Include Territories (+35)
    await new Promise(r => setTimeout(r, 150));
    document.querySelector('button[aria-label="Close Settings"]')?.click();
    await new Promise(r => setTimeout(r, 150));
    return document.body.innerText.includes('/ 230 Mastered');
  })()`);
  if (!territoryCheck) {
    throw new Error('Territories toggle did not update total count to 230 Mastered');
  }
  console.log('SMOKE PASS: Settings territory toggle (195 -> 230) verified');

  // Check for uncaught exceptions, console errors, or HTTP >= 400 responses
  const pageErrors = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
  const consoleErrors = cdp.events.filter(
    (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error',
  );
  const failedHttp = cdp.events.filter(
    (e) =>
      e.method === 'Network.responseReceived' &&
      e.params?.response?.status >= 400 &&
      !String(e.params?.response?.url).includes('favicon.ico'),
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
    // Windows may still hold lock briefly
  }
}
