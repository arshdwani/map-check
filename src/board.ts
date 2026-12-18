// The booth's second monitor. Reads the leaderboard from this machine's storage and listens to the game window over
// BroadcastChannel: no server, no Wi-Fi. Add ?operator for CSV export and clearing today's board.

import './board.css';
import { openChannel, type BoardMsg } from './booth/channel.ts';
import { BOARD_KEY, LocalBoard, browserStore, eyesForDay, localDay, toCsv, topForDay, type Entry } from './booth/leaderboard.ts';
import { clock } from './core/stats.ts';
import { RUN_SECONDS } from './core/config.ts';

const board = new LocalBoard(browserStore());
const byId = (id: string): HTMLElement => document.getElementById(id)!;
const operator = new URLSearchParams(location.search).has('operator');
if (operator) document.body.classList.add('operator');

/** A small element builder: text only, never HTML, so initials can't inject markup. */
function el(tag: string, className: string, ...children: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...children);
  return e;
}

let known = new Set<string>();
let first = true;

function row(e: Entry, i: number, value: string, sub: string, fresh: boolean): HTMLElement {
  return el('li', fresh ? 'fresh' : '', el('span', 'n', String(i + 1)), el('span', '', e.initials), el('span', 'v', value, el('span', 's', sub)));
}

function fill(list: HTMLElement, rows: HTMLElement[], empty: string): void {
  list.replaceChildren(...(rows.length ? rows : [el('li', 'empty', empty)]));
}

const scoresList = byId('scores'), eyesList = byId('eyes');
const liveH = byId('live-h'), liveBig = byId('live-big'), liveRow = byId('live-row');

function render(): void {
  const all = board.all();
  const day = localDay(Date.now());
  byId('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const scores = topForDay(all, day, 10);
  const eyes = eyesForDay(all, day, 5);
  const fresh = (e: Entry) => !first && !known.has(e.id);
  fill(scoresList, scores.map((e, i) => row(e, i, e.score.toLocaleString('en-US'), `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0} seen`, fresh(e))),
    'No scores yet today. Hands: click drones when they glow gold. Eyes: catch the hunters on the map.');
  fill(eyesList, eyes.map((e, i) => row(e, i, `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0}`, `seen in ${((e.stats.avgSpotMs ?? 0) / 1000).toFixed(1)} s`, fresh(e))),
    'Who sees the hunters first? Fewest missed, fastest eyes.');
  known = new Set(all.map((e) => e.id));
  first = false;
  if (!playing) idleLive(scores[0]);
}

let playing = false;
let pulseTimer = 0;

function live(head: string, big: string, ...parts: (string | [string, string])[]): void {
  liveH.textContent = head;
  liveBig.textContent = big;
  // A part is plain text or [bold, rest].
  liveRow.replaceChildren(...parts.map((p) => (typeof p === 'string' ? el('span', '', p) : el('span', '', el('b', '', p[0]), p[1]))));
}

function idleLive(best?: Entry): void {
  if (best) live('NEXT UP: YOU', best.score.toLocaleString('en-US'), ['to beat', ''], ` by ${best.initials}`);
  else live('NEXT UP: YOU', '–', 'Play 90 seconds. Get on the board.');
}

const pulseBox = byId('pulse');
function pulse(kind: 'hunter' | 'spot' | 'caught', big: string, small: string, ms: number): void {
  pulseBox.classList.remove('hunter', 'spot', 'caught');
  pulseBox.classList.add('on', kind);
  byId('pulse-b').textContent = big;
  byId('pulse-s').textContent = small;
  clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => pulseBox.classList.remove('on'), ms);
}

openChannel((m: BoardMsg) => {
  switch (m.type) {
    case 'phase':
      playing = m.phase === 'play' || m.phase === 'countdown';
      if (m.phase === 'attract') render();
      if (m.phase === 'countdown') live('NOW PLAYING', '0', 'get ready…');
      break;
    case 'live':
      live('NOW PLAYING', m.score.toLocaleString('en-US'), [clock(Math.ceil(RUN_SECONDS - m.t)), ' left'], [String(m.lastHits), ' last hits'], [`${m.seen}/${m.resolved}`, ' hunters seen']);
      break;
    case 'hunter':
      pulse('hunter', 'HUNTER INBOUND', 'Watch the map! Will they see it in time?', 1400);
      break;
    case 'spot':
      pulse('spot', `SEEN IN ${m.delay.toFixed(1)} s`, 'Eyes up!', 900);
      break;
    case 'caught':
      pulse('caught', 'CAUGHT!', 'Nobody checked the map…', 1100);
      break;
    case 'result':
      playing = false;
      live(`LAST PLAYER · #${m.place} TODAY`, m.score.toLocaleString('en-US'), [m.title, ''], [`${m.spotted}/${m.hunters}`, ' hunters seen']);
      break;
    case 'saved':
      render();
      break;
  }
});

window.addEventListener('storage', (e) => { if (e.key === BOARD_KEY) render(); });
// Midnight rollover and anything missed: refresh every 30 s.
setInterval(render, 30000);
render();

byId('csv').addEventListener('click', () => {
  const blob = new Blob([toCsv(board.all())], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `map-check-${localDay(Date.now())}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});
let armed = 0;
byId('clear-day').addEventListener('click', (ev) => {
  const btn = ev.currentTarget as HTMLButtonElement;
  if (Date.now() - armed > 4000) {
    armed = Date.now();
    btn.textContent = 'Click again to clear today';
    setTimeout(() => (btn.textContent = 'Clear today'), 4000);
    return;
  }
  board.clearDay(localDay(Date.now()));
  btn.textContent = 'Cleared';
  render();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(() => {});
}
