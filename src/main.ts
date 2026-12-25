// The booth app: attract (a bot plays a demo) → countdown → 90-second run → score card (+ initials) → back to
// attract. One canvas, fixed-step simulation, and a watchdog so the booth never gets stuck on one player.

import { DT, H, OVERTIME_AT, RUN_SECONDS, W } from './core/config.ts';
import { SKILLS, botAct, newBot, playBot, type Bot } from './core/bot.ts';
import { callKey, drain, newRun, pointer, step, type Run } from './core/sim.ts';
import { summarize, versusPro, type Result } from './core/stats.ts';
import { duelLine, duelResult, duelSchedule, rivalFrom, rivalOnHunter, rivalScoreAt, type DuelResult, type Rival } from './core/duel.ts';
import { RivalDesk, rivalName } from './booth/rival.ts';
import { qrEncode } from './booth/qr.ts';
import { shareHash } from './booth/share.ts';
import { beatsBy } from './audio/beat.ts';
import { Sfx } from './audio/sfx.ts';
import { openChannel } from './booth/channel.ts';
import {
  BOARD_KEY, LocalBoard, browserStore, cleanInitials, eyesForDay, eyesPlaceFor, isSample, localDay, placeFor, topForDay, type Entry,
} from './booth/leaderboard.ts';
import { INK } from './render/paint.ts';
import { Scene } from './render/scene.ts';
import { CARD_GUARD, drawAttract, drawCard, drawCountdown, drawMute, type Button, type CardState } from './render/screens.ts';
import { startSoak, type Soak } from './booth/soak.ts';

type Mode = 'attract' | 'countdown' | 'play' | 'results';

const params = new URLSearchParams(location.search);
const soakMode = params.has('soak');
// ?film: the normal booth flow, but a bot plays the run (for recording the demo video). Scores still qualify.
const filmMode = params.has('film');
const botPlays = soakMode || filmMode;
const autostart = filmMode && params.has('autostart'); // film: skip the key press (second-screen footage)
const speed = Math.max(1, Math.min(8, Number(params.get('speed') ?? 1)));
// Soak/film: which bot plays (?bot=sharp|average|demo|headDown); its cursor is drawn so footage shows the clicks.
const botName = params.get('bot') ?? '';
const soakSkill = botName in SKILLS ? SKILLS[botName as keyof typeof SKILLS] : SKILLS.average;

// Where the take-home card lives: the public site (VITE_PUBLIC_URL at build time), or this site when it is public.
// A booth PC serving from localhost with no public URL shows no QR, because a phone couldn't open it.
const localHost = /^(localhost|127\.|\[::1]|0\.0\.0\.0)/.test(location.hostname) || location.protocol === 'file:';
const shareBase = import.meta.env.VITE_PUBLIC_URL
  ? new URL('card.html', import.meta.env.VITE_PUBLIC_URL).href
  : localHost ? null : new URL('card.html', location.href).href;

const IDLE_PLAY = 15; // s without input during a run → abandon it, back to attract
const CARD_SECONDS = 15; // score card before the next player (no initials)
const INITIALS_SECONDS = 25;
const COUNTDOWN = 2.4;

// Reduced motion: no shake, spin or slides; everything still happens, it just appears.
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
const sfx = new Sfx();
const board = new LocalBoard(browserStore(), soakMode ? `${BOARD_KEY}.soak` : BOARD_KEY);
const channel = openChannel();
const scene = new Scene();
const soak: Soak | null = soakMode ? startSoak() : null;
// Beat the player before you: the last person to finish a run waits here for the next one.
const desk = new RivalDesk();

let mode: Mode = 'attract';
let modeAt = 0; // real time the mode started (s)
let attractAt = 0; // when the attract loop began (demo runs restart inside it)
let run: Run = newRun(randomSeed());
let bot: Bot | null = newBot(SKILLS.demo, run.seed);
let card: CardState | null = null;
let rival: Rival | null = null; // who this run duels (null: a normal run)
let duel: DuelResult | null = null; // how the finished duel went
let finished: Run | null = null; // the run on the score card, to hand to the next player as their rival
let rivalPosted = false;
let lastInput = 0;
let lastLive = 0;
let buttons: Button[] = [];
let lists = { at: -99, today: [] as Entry[], eyes: [] as Entry[] };
let view = { s: 1, ox: 0, oy: 0, dpr: 1 };
let acc = 0;
let last = performance.now() / 1000;

sfx.setMuted(localStorage.getItem('mapcheck.muted') === '1' || soakMode);

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
}

function now(): number {
  return performance.now() / 1000;
}

function setMode(m: Mode): void {
  mode = m;
  modeAt = now();
  channel.post({ type: 'phase', phase: m });
}

function toAttract(keepLoop = false): void {
  if (!keepLoop) attractAt = now();
  run = newRun(randomSeed());
  bot = newBot(SKILLS.demo, run.seed);
  scene.reset();
  card = null;
  rival = null;
  duel = null;
  finished = null;
  setMode('attract');
}

/** The idle watchdog or the operator (Esc) resets the booth: back to attract, and nobody to duel. */
function resetBooth(): void {
  desk.idleReset();
  postRival();
  toAttract();
}

function postRival(): void {
  const r = desk.peek(now());
  rivalPosted = !!r;
  channel.post({ type: 'rival', rival: r ? { initials: r.initials, score: r.score } : null });
}

function startGame(): void {
  const seed = randomSeed();
  rival = desk.take(now());
  // A duel plays the rival's run with the hunters moved to other cloud banks; otherwise a fresh run from the seed.
  run = newRun(seed, rival ? duelSchedule(rival.plan, seed) : undefined);
  bot = botPlays ? newBot(soakSkill, run.seed) : null;
  scene.reset();
  card = null;
  duel = null;
  finished = null;
  lastInput = now();
  setMode('countdown');
  postRival();
}

function finishRun(): void {
  const result = summarize(run);
  const all = board.all();
  const day = localDay(Date.now());
  const place = placeFor(all, day, result.score);
  const eyesPlace = eyesPlaceFor(all, day, result.awareness);
  const qualifies = !soakMode && (place <= 10 || eyesPlace <= 5) && result.score > 0;
  // The pro bot plays the same seed (a few ms): the card shows where it looked, and the first coach line compares.
  const pro = summarize(playBot(SKILLS.sharp, run.seed, run.plan));
  duel = rival ? duelResult(run, rival) : null;
  finished = run;
  // A duel takes one of the three lines on the card.
  const lines = [versusPro(result, pro), ...result.lines.slice(1)].slice(0, duel ? 2 : 3);
  card = { result, pro, lines, duel: duel ? duelLine(duel) : null, place, eyesPlace, sample: all.some((e) => e.day === day && isSample(e)), qualifies, initials: '', saved: false, age: 0, autoIn: qualifies ? INITIALS_SECONDS : CARD_SECONDS, qr: null };
  // Runs that don't make the board are still counted for "#N today"; an empty run (score 0) is not kept at all.
  if (!qualifies && (result.score > 0 || soakMode)) save(result, soakMode ? 'BOT' : '???');
  channel.post({
    type: 'result', score: result.score, awareness: result.awareness, spotted: result.spotted, hunters: result.hunters, title: result.title, initials: null, place,
    duel: duel ? { rival: duel.rival, rivalScore: duel.them, winner: duel.winner, sooner: duel.sooner, later: duel.later } : undefined,
  });
  sfx.end();
  soak?.runDone(result);
  setMode('results');
}

function save(result: Result, initials: string): void {
  board.add({
    initials, score: result.score, at: Date.now(),
    stats: {
      awareness: result.awareness, cs: result.csPct, spotted: result.spotted, hunters: result.hunters, avgSpotMs: Math.round(result.avgSpot * 1000), falseCalls: result.falseCalls,
      // Duel runs only: 1 won, 0 lost, 0.5 draw (old entries simply lack it).
      ...(duel ? { duel: duel.winner === 'you' ? 1 : duel.winner === 'rival' ? 0 : 0.5 } : {}),
    },
  });
  // The person who just played is the one the next player has to beat: by initials, or as "#14" without them.
  const name = rivalName(cleanInitials(initials), card?.place ?? 0);
  if (finished && desk.offer(rivalFrom(finished, name), botPlays, now())) postRival();
  if (card) {
    card.saved = true;
    card.initials = initials === '???' ? '' : initials;
    card.qr = shareBase ? qrEncode(`${shareBase}#${shareHash({
      initials: card.initials, score: result.score, title: result.title, spotted: result.spotted, hunters: result.hunters,
      avgSpot: result.avgSpot, proAvgSpot: card.pro?.avgSpot ?? 0, lastHits: result.lastHits, ripeTotal: result.ripeTotal,
      bestCombo: result.bestCombo, day: localDay(Date.now()),
    })}`) : null;
    card.autoIn = Math.min(card.autoIn, card.qr ? 15 : 10); // time to scan the QR
  }
  lists.at = -99;
  channel.post({ type: 'saved', initials: initials === '???' ? undefined : cleanInitials(initials) });
}

// ---- Input -------------------------------------------------------------------------------------------------------

function toLogical(e: PointerEvent): { x: number; y: number } {
  return { x: (e.clientX - view.ox) / view.s, y: (e.clientY - view.oy) / view.s };
}

function hit(x: number, y: number): Button | undefined {
  return buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

function toggleMute(): void {
  sfx.setMuted(!sfx.muted);
  localStorage.setItem('mapcheck.muted', sfx.muted ? '1' : '0');
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sfx.unlock();
  lastInput = now();
  const p = toLogical(e);
  const b = hit(p.x, p.y);
  if (b?.id === 'mute') return toggleMute();
  switch (mode) {
    case 'attract':
      startGame();
      break;
    case 'play':
      pointer(run, p.x, p.y);
      break;
    case 'results':
      if (b && (card?.age ?? 0) > CARD_GUARD) cardButton(b.id);
      break;
    default:
      break;
  }
});

function cardButton(id: string): void {
  if (!card) return;
  if (id === 'again') startGame();
  else if (id === 'ok') save(card.result, card.initials || '???');
  else if (id === 'del') card.initials = card.initials.slice(0, -1);
  else if (id.startsWith('key:') && card.initials.length < 3) {
    card.initials += id.slice(4);
    sfx.key();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  sfx.unlock();
  lastInput = now();
  const k = e.key;
  if (k === 'm' || k === 'M') {
    if (!(mode === 'results' && card?.qualifies && !card.saved)) return toggleMute();
  }
  if (k === 'f' || k === 'F') {
    if (!(mode === 'results' && card?.qualifies && !card.saved)) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.().catch(() => {});
      return;
    }
  }
  if (k === 'Escape') {
    resetBooth();
    return;
  }
  switch (mode) {
    case 'attract':
      if (!e.metaKey && !e.ctrlKey && !e.altKey) startGame();
      break;
    case 'play':
      if (k === ' ' || k === 'Enter') {
        e.preventDefault();
        callKey(run);
      }
      break;
    case 'results':
      if ((card?.age ?? 0) <= CARD_GUARD) break;
      if (card?.qualifies && !card.saved) {
        if (/^[a-z0-9]$/i.test(k)) cardButton(`key:${k.toUpperCase()}`);
        else if (k === 'Backspace') cardButton('del');
        else if (k === 'Enter') cardButton('ok');
      } else if (k === ' ' || k === 'Enter') {
        e.preventDefault();
        startGame();
      }
      break;
    default:
      break;
  }
});

window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('storage', (e) => {
  if (e.key === BOARD_KEY) lists.at = -99;
});

// ---- Loop --------------------------------------------------------------------------------------------------------

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const s = Math.min(w / W, h / H);
  view = { s, ox: (w - W * s) / 2, oy: (h - H * s) / 2, dpr };
}
window.addEventListener('resize', resize);
resize();

function handleEvents(): void {
  for (const e of drain(run)) {
    scene.onEvent(e, run);
    if (mode !== 'play') continue;
    switch (e.type) {
      case 'lastHit': sfx.lastHit(e.combo); break;
      case 'missed': sfx.missed(); break;
      case 'whiff': sfx.whiff(); break;
      case 'spot': sfx.spot(); channel.post({ type: 'spot', delay: e.delay, rival: rival ? rivalOnHunter(rival, e.hunter) : undefined }); break;
      case 'caught': sfx.caught(); channel.post({ type: 'caught', rival: rival ? rivalOnHunter(rival, e.hunter) : undefined }); break;
      case 'falseCall': sfx.falseCall(); break;
      case 'jam': sfx.jam(); break;
      case 'overtime': sfx.overtime(); break;
      case 'hunter': channel.post({ type: 'hunter' }); break;
      default: break;
    }
  }
}

function frame(): void {
  const t = now();
  const dt = Math.min(0.1, t - last);
  last = t;
  soak?.frame(dt);

  if (mode === 'attract' || mode === 'play') {
    acc += dt * (soakMode ? speed : 1);
    let steps = 0;
    while (acc >= DT && steps < 8 * speed) {
      if (bot) botAct(bot, run);
      const beat = beatsBy(run.t);
      step(run);
      if (mode === 'play' && !run.over && beatsBy(run.t) > beat) sfx.storm(beat, (run.t - OVERTIME_AT) / (RUN_SECONDS - OVERTIME_AT));
      acc -= DT;
      steps++;
    }
    if (steps >= 8 * speed) acc = 0; // never spiral after a stall (tab hidden, slow frame)
    handleEvents();
    if (mode === 'attract' && run.over) toAttract(true);
    if (mode === 'play') {
      if (run.over) finishRun();
      else if (!botPlays && t - lastInput > IDLE_PLAY) resetBooth();
      else if (t - lastLive > 0.25) {
        lastLive = t;
        const resolved = run.hunters.filter((h) => h.state === 'spotted' || h.state === 'caught').length;
        const so = rival ? duelResult(run, rival) : null;
        channel.post({
          type: 'live', t: run.t, score: run.score, lastHits: run.lastHits,
          seen: run.hunters.filter((h) => h.state === 'spotted').length, resolved,
          hunting: run.hunters.filter((h) => h.state === 'active').length,
          duel: rival && so ? { rival: rival.initials, rivalScore: rivalScoreAt(rival, run.t), sooner: so.sooner, later: so.later } : undefined,
        });
      }
    }
  } else if (mode === 'countdown') {
    const k = t - modeAt;
    const before = Math.floor((k - dt) / 0.6), after = Math.floor(k / 0.6);
    if (after !== before && after <= 3) (after < 3 ? sfx.tick() : sfx.go());
    if (k >= COUNTDOWN) {
      setMode('play');
      lastInput = t;
      acc = 0;
    }
  } else if (mode === 'results' && card) {
    card.age = t - modeAt;
    card.autoIn -= dt;
    if (soakMode && card.age > 1.5) card.autoIn = 0;
    if (card.autoIn <= 0) {
      if (card.qualifies && !card.saved) save(card.result, card.initials || '???');
      else if (soakMode) startGame();
      else toAttract();
    }
  }
  if (mode === 'attract' && (soakMode || autostart) && t - modeAt > 1) startGame();
  if (mode === 'attract' && rivalPosted && !desk.peek(t)) postRival(); // the booth sat empty too long

  scene.tick(dt);
  draw(t);
  requestAnimationFrame(frame);
}

function draw(t: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const { s, ox, oy, dpr } = view;
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  scene.draw(ctx, run, { now: t, hints: mode === 'play', still: calm.matches, rival: mode === 'play' || mode === 'countdown' ? rival : null, cursor: mode === 'attract' || (botPlays && mode === 'play') ? bot?.cursor : null });
  buttons = [];
  if (mode === 'attract') {
    if (t - lists.at > 5) {
      const all = board.all(), day = localDay(Date.now());
      lists = { at: t, today: topForDay(all, day, 6), eyes: eyesForDay(all, day, 4) };
    }
    drawAttract(ctx, t, t - attractAt, lists.today, lists.eyes, calm.matches);
  } else if (mode === 'countdown') {
    drawCountdown(ctx, t - modeAt, calm.matches, rival);
  } else if (mode === 'results' && card) {
    buttons = drawCard(ctx, card, t, calm.matches);
  }
  buttons.push(drawMute(ctx, sfx.muted));
  ctx.restore();
}

scene.warm(ctx);
setMode('attract');
requestAnimationFrame(frame);

if (import.meta.env.PROD && 'serviceWorker' in navigator && !soakMode) {
  void navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Read-only hook for the headless QA and soak scripts.
(window as unknown as { __mapcheck: object }).__mapcheck = {
  get mode() { return mode; },
  get t() { return run.t; },
  get score() { return run.score; },
  get card() { return card ? { ...card.result, place: card.place, qualifies: card.qualifies } : null; },
};
