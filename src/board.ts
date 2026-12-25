// The booth's second monitor. Reads the leaderboard from this machine's storage and listens to the game window over
// BroadcastChannel: no server, no Wi-Fi. Add ?operator for CSV export and clearing today's board.

import './board.css';
import { openChannel, type BoardMsg } from './booth/channel.ts';
import { BOARD_KEY, LocalBoard, browserStore, eyesForDay, isSample, localDay, SAMPLE_LABEL, toCsv, topForDay, type Entry } from './booth/leaderboard.ts';
import { clock } from './core/stats.ts';
import { RUN_SECONDS } from './core/config.ts';
import { drawNab, drawPaws, type Mood } from './render/nab.ts';
import { drawBackdrop } from './render/world.ts';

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
// When each new entry first showed up here. One save redraws the board more than once (storage event, then the game's
// messages), so a new row stays highlighted for a moment instead of only until the next redraw.
const arrived = new Map<string, number>();
const FRESH_MS = 2500;

function row(e: Entry, i: number, value: string, sub: string, fresh: boolean): HTMLElement {
  return el('li', fresh ? 'fresh' : '', el('span', 'n', String(i + 1)), el('span', '', e.initials, ...(isSample(e) ? [el('span', 'sample', 'sample')] : [])), el('span', 'v', value, el('span', 's', sub)));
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
  const at = performance.now();
  for (const e of all) if (!first && !known.has(e.id)) arrived.set(e.id, at);
  for (const [id, since] of arrived) if (at - since > FRESH_MS) arrived.delete(id);
  const fresh = (e: Entry) => arrived.has(e.id);
  fill(scoresList, scores.map((e, i) => row(e, i, e.score.toLocaleString('en-US'), `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0} seen`, fresh(e))),
    'No scores yet today. Hands: click the drones when they glow gold. Eyes: catch Nab, the hunter, on the map.');
  fill(eyesList, eyes.map((e, i) => row(e, i, `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0}`, `seen in ${((e.stats.avgSpotMs ?? 0) / 1000).toFixed(1)} s`, fresh(e))),
    'Who sees the hunters first? Fewest missed, fastest eyes.');
  byId('scores-sample').textContent = scores.some(isSample) ? SAMPLE_LABEL : '';
  byId('eyes-sample').textContent = eyes.some(isSample) ? SAMPLE_LABEL : '';
  known = new Set(all.map((e) => e.id));
  first = false;
  if (!playing && !showingResult) idleLive(scores[0]);
}

let playing = false;
let showingResult = false; // the last run's result stays up until the booth is back in attract
let pulseTimer = 0;
// Beat the player before you: who the next player will duel, who the current one is dueling, and how the last
// duel ended (until the challenger saves initials, the board calls them CHALLENGER).
let nextRival: { initials: string; score: number } | null = null;
let duelNow: { initials: string; score: number } | null = null;
let lastDuel: { rival: string; winner: 'you' | 'rival' | 'draw' } | null = null;
const fmt = (n: number): string => n.toLocaleString('en-US');

function live(head: string, big: string, ...parts: (string | [string, string])[]): void {
  liveH.textContent = head;
  liveBig.textContent = big;
  // A part is plain text or [bold, rest].
  liveRow.replaceChildren(...parts.map((p) => (typeof p === 'string' ? el('span', '', p) : el('span', '', el('b', '', p[0]), p[1]))));
}

function idleLive(best?: Entry): void {
  if (nextRival) live(`NEXT UP: BEAT ${nextRival.initials}`, fmt(nextRival.score), ['same run', ', the hunters from other clouds']);
  else if (best) live('NEXT UP: YOU', best.score.toLocaleString('en-US'), ['to beat', ''], ` by ${best.initials}${isSample(best) ? ' (sample score)' : ''}`);
  else live('NEXT UP: YOU', '–', 'Play 90 seconds. Get on the board.');
}

// ---- Nab: on the panel's edge all day, and big in the middle when something happens ------------------------------
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const pen = (id: string): CanvasRenderingContext2D => (byId(id) as HTMLCanvasElement).getContext('2d')!;
drawBackdrop(pen('sky'));
const perch = pen('nab'), stage = pen('pulse-nab');
let mood: Mood = 'sneak';
let moodUntil = 0;
function drawNabs(): void {
  const now = performance.now(), t = calm.matches ? 0.6 : now / 1000;
  const m = now < moodUntil ? mood : 'sneak';
  perch.clearRect(0, 0, 720, 460);
  // Startled ears are long, so he ducks a little to fit.
  drawNab(perch, 360, m === 'startled' ? 390 : m === 'smug' ? 350 : 330 + Math.sin(t * 1.3) * 10, m === 'startled' ? 250 : 320, { mood: m, t, grip: 1000 });
  perch.clearRect(0, 420, 720, 40);
  drawPaws(perch, 360, 410, 300);
  if (now < moodUntil + 300) {
    stage.clearRect(0, 0, 760, 560);
    drawNab(stage, 380, mood === 'startled' ? 430 : 350, mood === 'startled' ? 290 : 380, { mood, t, look: mood === 'smug' ? 0 : undefined, grip: 1000 });
  }
}
drawNabs();
setInterval(drawNabs, calm.matches ? 250 : 50);

const pulseBox = byId('pulse');
function pulse(kind: 'hunter' | 'spot' | 'caught', big: string, small: string, ms: number): void {
  pulseBox.classList.remove('hunter', 'spot', 'caught');
  pulseBox.classList.add('on', kind);
  byId('pulse-b').textContent = big;
  byId('pulse-s').textContent = small;
  mood = kind === 'hunter' ? 'sneak' : kind === 'spot' ? 'startled' : 'smug';
  moodUntil = performance.now() + ms;
  drawNabs();
  clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => pulseBox.classList.remove('on'), ms);
}

openChannel((m: BoardMsg) => {
  switch (m.type) {
    case 'phase':
      playing = m.phase === 'play' || m.phase === 'countdown';
      if (m.phase !== 'results') showingResult = false;
      if (m.phase === 'attract') render();
      if (m.phase === 'countdown') {
        duelNow = nextRival;
        lastDuel = null;
        if (duelNow) live(`DUEL · CHALLENGER vs ${duelNow.initials}`, '0', [fmt(duelNow.score), ' to beat'], 'get ready…');
        else live('NOW PLAYING', '0', 'get ready…');
      }
      break;
    case 'rival':
      nextRival = m.rival;
      if (!playing) render();
      break;
    case 'live':
      if (m.duel) {
        live(`DUEL · CHALLENGER vs ${m.duel.rival}`, fmt(m.score), [clock(Math.ceil(RUN_SECONDS - m.t)), ' left'], [fmt(m.duel.rivalScore), ` ${m.duel.rival}`], [`${m.duel.sooner}–${m.duel.later}`, ' seen sooner']);
      } else {
        live('NOW PLAYING', fmt(m.score), [clock(Math.ceil(RUN_SECONDS - m.t)), ' left'], [String(m.lastHits), ' last hits'], [`${m.seen}/${m.resolved}`, ' hunters seen']);
      }
      break;
    case 'hunter':
      pulse('hunter', 'HUNTER INBOUND', 'Nab is on the map. Will they see him in time?', 1400);
      break;
    case 'spot':
      pulse('spot', `SEEN IN ${m.delay.toFixed(1)} s`, m.rival ? `Player before: ${m.rival}.` : 'Eyes up! Nab did not like that.', 900);
      break;
    case 'caught':
      pulse('caught', 'NABBED!', m.rival ? `Player before: ${m.rival}.` : 'Nobody checked the map…', 1100);
      break;
    case 'result':
      playing = false;
      duelNow = null;
      showingResult = true;
      if (m.duel) {
        lastDuel = { rival: m.duel.rival, winner: m.duel.winner };
        live(duelHead('CHALLENGER'), fmt(m.score), [fmt(m.duel.rivalScore), ` ${m.duel.rival}`], [`${m.duel.sooner}–${m.duel.later}`, ' hunters seen sooner'], [`#${m.place}`, ' today']);
      } else {
        live(`LAST PLAYER · #${m.place} TODAY`, fmt(m.score), [m.title, ''], [`${m.spotted}/${m.hunters}`, ' hunters seen']);
      }
      break;
    case 'saved':
      render();
      // The challenger has a name now: put both on the duel's result.
      if (lastDuel && m.initials) liveH.textContent = duelHead(m.initials);
      break;
  }
});

function duelHead(you: string): string {
  if (!lastDuel) return '';
  const them = lastDuel.rival;
  return lastDuel.winner === 'you' ? `DUEL · ${you} BEAT ${them}` : lastDuel.winner === 'rival' ? `DUEL · ${them} HELD OFF ${you}` : `DUEL · ${you} AND ${them} DRAW`;
}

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
