// A small Chrome DevTools Protocol driver for the booth checks: headless Chrome, a throwaway profile, one page.
// No npm dependencies (Node 22+ has WebSocket and fetch). Set CHROME=/path/to/chrome if it isn't found.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROMES = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];

export async function chrome({ width = 1920, height = 1080, port = 9400 } = {}) {
  const bin = CHROMES.find((p) => p && existsSync(p));
  if (!bin) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  const profile = mkdtempSync(join(tmpdir(), 'map-check-chrome-'));
  const proc = spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    // A booth check must run at full speed: no throttling for pages Chrome thinks are in the background.
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    'about:blank'], { stdio: 'ignore' });
  let info = null;
  for (let i = 0; i < 100 && !info; i++) {
    await sleep(100);
    info = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json(), () => null);
  }
  if (!info) { proc.kill(); throw new Error('Chrome did not start'); }

  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let seq = 0;
  const pending = new Map(), listeners = new Set();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    const p = msg.id && pending.get(msg.id);
    if (p) { pending.delete(msg.id); if (msg.error) p.no(new Error(msg.error.message)); else p.ok(msg.result); }
    else for (const l of listeners) l(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const id = ++seq;
    pending.set(id, { ok, no });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  // Drive the tab Chrome opened (a second tab would leave this one in front and ours in the background).
  const { targetInfos } = await send('Target.getTargets');
  const first = targetInfos.find((t) => t.type === 'page');
  const targetId = first ? first.targetId : (await send('Target.createTarget', { url: 'about:blank' })).targetId;
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const loadEvent = () => new Promise((ok) => {
    const l = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { listeners.delete(l); ok(); } };
    listeners.add(l);
  });

  return {
    page,
    async goto(url) { const loaded = loadEvent(); await page('Page.navigate', { url }); await Promise.race([loaded, sleep(15000)]); },
    async eval(expression) {
      const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async screenshot(file) { const { data } = await page('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(data, 'base64')); },
    async tap(x, y) {
      await page('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    /** Open a URL in a second window of the same browser (same origin storage and BroadcastChannel; not a hidden tab). */
    async open(url) { await send('Target.createTarget', { url, newWindow: true, background: true }); },
    async close() { try { await send('Browser.close'); } catch { /* already gone */ } ws.close(); proc.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true }); },
  };
}
