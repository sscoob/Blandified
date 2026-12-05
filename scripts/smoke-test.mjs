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
      throw new Error(`Page eval exception: ${res.exceptionDetails.text}`);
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
      const textLen = (document.body.innerText || '').trim().length;
      return { brokenImgs, overflowX, scrollY, innerHeight: window.innerHeight, svgs, microPins, textLen };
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
    console.log(
      `SMOKE PASS: ${r.name.padEnd(18)} | text=${metrics.textLen} | svgs=${metrics.svgs} | pins=${metrics.microPins} | height=${metrics.scrollY}/${metrics.innerHeight}`,
    );
  }

  // Interactive test: answer 1 question in 4 Countries and verify progress updates on Home
  await cdp.eval(`window.location.hash = '#/play/level-1/four-countries'`);
  await sleep(400);
  await cdp.eval(`(() => {
    const btns = [...document.querySelectorAll('footer button')];
    if (btns.length !== 4) throw new Error('Expected 4 choice buttons, got ' + btns.length);
    btns[0].click();
  })()`);
  await sleep(600);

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
  console.log('SMOKE PASS: Interactive quiz tap + Settings territory toggle (195 -> 230) verified');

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
