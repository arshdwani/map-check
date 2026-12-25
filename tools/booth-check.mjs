// Booth checks in a real (headless) Chrome against the production build in dist/:
//   offline  load the game and the board, STOP the server, reload: both must come back from the service worker
//   board    the board in one window, a bot playing in another: the live panel follows the run over
//            BroadcastChannel and the HUNTER INBOUND banner fires; empty messages fill their panel
//   touch    a tap in a phone-sized landscape view starts a run; portrait shows the "turn sideways" hint
//   qr       our QR codes, versions 1 to 10, decoded by Chrome's own BarcodeDetector (skipped where Chrome lacks it)
//   soak     a bot plays run after run through the real app; prints frame times and heap (args: minutes, speed)
// Usage: npm run build && node tools/booth-check.mjs offline board touch qr   ·   node tools/booth-check.mjs soak 5 8
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chrome, sleep } from './cdp.mjs';
import { qrEncode } from '../src/booth/qr.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 5190, BASE = `http://localhost:${PORT}/`;
const args = process.argv.slice(2);
const checks = args.filter((a) => /^[a-z]+$/.test(a));
let failed = false;

function serve() {
  const p = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  return { proc: p, ready: (async () => { for (let i = 0; i < 100; i++) { if (await fetch(BASE).then((r) => r.ok, () => false)) return; await sleep(100); } throw new Error('preview server did not start'); })() };
}
function report(name, pass, detail) {
  if (!pass) failed = true;
  console.log(`${pass === null ? 'SKIP' : pass ? 'PASS' : 'FAIL'}  ${name.padEnd(7)} ${JSON.stringify(detail)}`);
}

async function offline() {
  const server = serve(); await server.ready;
  const b = await chrome({ port: 9401 });
  try {
    await b.page('Page.addScriptToEvaluateOnNewDocument', { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)),true)" });
    await b.goto(BASE);
    const swReady = await b.eval('navigator.serviceWorker.ready.then(() => true)');
    await b.goto(`${BASE}board.html`);
    await b.goto(BASE);
    const controlled = await b.eval('!!navigator.serviceWorker.controller');
    server.proc.kill(); await sleep(800);
    const serverDown = await b.eval(`fetch('${BASE}__nope', { cache: 'no-store' }).then(() => false, () => true)`);
    await b.goto(`${BASE}?offline-test`); await sleep(1500);
    const game = await b.eval('window.__mapcheck?.mode ?? null');
    const errors = await b.eval('window.__errs.length');
    await b.goto(`${BASE}board.html`); await sleep(500);
    const board = await b.eval("document.querySelector('h1')?.textContent ?? null");
    report('offline', swReady && controlled && serverDown && game === 'attract' && errors === 0 && /MAP CHECK/i.test(board ?? ''),
      { swReady, controlled, serverDown, game, errors, board });
  } finally { server.proc.kill(); await b.close(); }
}

async function board() {
  const server = serve(); await server.ready;
  const b = await chrome({ port: 9402 });
  try {
    await b.goto(`${BASE}board.html`);
    // A fresh board: each empty message must use the panel's width (it once printed one word per line).
    const emptyLines = await b.eval("[...document.querySelectorAll('li.empty')].map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)))");
    await b.open(`${BASE}?soak&speed=1`);
    let pulsed = false;
    for (let i = 0; i < 120 && !pulsed; i++) { await sleep(250); pulsed = await b.eval("document.getElementById('pulse').classList.contains('hunter')"); }
    await sleep(1500);
    const live = await b.eval("document.getElementById('live-h').textContent + ' | ' + document.getElementById('live-row').textContent");
    report('board', pulsed && /left/.test(live) && emptyLines.length === 2 && emptyLines.every((n) => n <= 4), { pulsed, live, emptyLines });
  } finally { server.proc.kill(); await b.close(); }
}

async function touch() {
  const server = serve(); await server.ready;
  const b = await chrome({ port: 9403, width: 844, height: 390 });
  try {
    await b.page('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 3, mobile: true });
    await b.page('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await b.goto(BASE); await sleep(1200);
    const before = await b.eval('window.__mapcheck.mode');
    await b.tap(422, 195); await sleep(400);
    const afterTap = await b.eval('window.__mapcheck.mode');
    await b.page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await sleep(500);
    const portraitHint = await b.eval("getComputedStyle(document.getElementById('rotate')).display");
    report('touch', before === 'attract' && afterTap === 'countdown' && portraitHint !== 'none', { before, afterTap, portraitHint });
  } finally { server.proc.kill(); await b.close(); }
}

async function qr() {
  const server = serve(); await server.ready;
  const b = await chrome({ port: 9404, width: 900, height: 700 });
  try {
    await b.goto(`${BASE}card.html`);
    if (!(await b.eval("'BarcodeDetector' in window"))) { report('qr', null, 'this Chrome has no BarcodeDetector (macOS has it)'); return; }
    const texts = ['HELLO', 'x'.repeat(60), 'Map Check · über ✓', '0123456789'.repeat(19),
      `${BASE}card.html#v1,SKY,3184,Shotcaller,17,17,1.4,1.0,50,56,23,2026-12-16`, 'https://a.b/' + 'q'.repeat(150)];
    const results = [];
    for (const t of texts) {
      const m = qrEncode(t);
      const got = await b.eval(`(async () => {
        const m = ${JSON.stringify(m)}, px = 6, q = 4, c = document.createElement('canvas');
        c.width = c.height = (m.length + 2 * q) * px;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
        m.forEach((row, y) => row.forEach((d, x) => { if (d) g.fillRect((x + q) * px, (y + q) * px, px, px); }));
        const found = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c);
        return found.length === 1 ? found[0].rawValue : null;
      })()`);
      results.push({ version: (m.length - 17) / 4, ok: got === t });
    }
    report('qr', results.every((r) => r.ok), results);
  } finally { server.proc.kill(); await b.close(); }
}

async function soak() {
  const [minutes = 5, speed = 8] = args.filter((a) => /^\d+(\.\d+)?$/.test(a)).map(Number);
  const server = serve(); await server.ready;
  const b = await chrome({ port: 9405 });
  try {
    await b.goto(`${BASE}?soak&speed=${speed}`);
    await sleep(minutes * 60000);
    const s = await b.eval('JSON.parse(JSON.stringify(window.__soak))');
    delete s.scores;
    report('soak', s.runs > 0 && s.p99 < 20, { minutes, speed, ...s }); // p99 under 20 ms; long frames are printed (a busy machine adds some)
  } finally { server.proc.kill(); await b.close(); }
}

const all = { offline, board, touch, qr, soak };
for (const c of checks.length ? checks : ['offline', 'board', 'touch', 'qr']) {
  if (!all[c]) { console.log(`unknown check: ${c}`); failed = true; continue; }
  await all[c]();
}
process.exit(failed ? 1 : 0);
