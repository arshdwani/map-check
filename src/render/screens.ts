// The booth screens around a run: attract (title + live demo), countdown, and the score card with the 90-second
// timeline, the coach lines and arcade initials. Each draw returns its buttons so the app can hit-test clicks.

import { FALSE_CALL_EYES, H, PRO_PAR, RUN_SECONDS, W } from '../core/config.ts';
import { GUESSING, clock, type Result } from '../core/stats.ts';
import { SAMPLE_LABEL, isSample, type Entry } from '../booth/leaderboard.ts';
import type { Rival } from '../core/duel.ts';
import { drawMini, drawNab, drawPaws, type Mood } from './nab.ts';
import { C, INK, circle, clamp, ease, inked, para, roundRect, text, type Ctx } from './paint.ts';
import { drawBug } from './units.ts';
import { drawBackdrop, drawFront } from './world.ts';

export interface Button { id: string; x: number; y: number; w: number; h: number }

/** s the score card ignores clicks and keys: a player still clicking the map when time ends must not lose the card. */
export const CARD_GUARD = 1.2;
/** PLAY AGAIN sits far from the map, where those last clicks land. */
export const AGAIN: Button = { id: 'again', x: 230, y: 900, w: 350, h: 84 };

export const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** The on-screen keys for initials: three rows, left of the map for the same reason as PLAY AGAIN. */
export function initialsKeys(): Button[] {
  const x = 550, y = 812, w = 70, h = 58, gap = 8;
  const keys = KEYS.map((L, i) => ({ id: `key:${L}`, x: x + (i % 9) * (w + gap), y: y + Math.floor(i / 9) * (h + gap), w, h }));
  const rx = x + 9 * (w + gap);
  return [...keys, { id: 'del', x: rx, y, w: 150, h }, { id: 'ok', x: rx, y: y + h + gap, w: 150, h: 2 * h + gap }];
}

function button(ctx: Ctx, b: Button, label: string, primary: boolean, px = 34): Button {
  ctx.fillStyle = primary ? '#ffcb1f' : 'rgba(127, 208, 255, 0.12)';
  roundRect(ctx, b.x, b.y, b.w, b.h, Math.min(24, b.h / 2));
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffffff' : C.panelLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, px, primary ? INK : C.ink, 'center', 900);
  return b;
}

/** Attract loop: 7 s of title card, then 11 s of the bot's live demo with labels on what to watch. */
export const ATTRACT_TITLE = 7;
export const ATTRACT_CYCLE = 18;

export function drawAttract(ctx: Ctx, now: number, age: number, today: Entry[], eyes: Entry[], still: boolean): Button[] {
  const k = age % ATTRACT_CYCLE;
  if (k >= ATTRACT_TITLE) drawDemoLabels(ctx, now, k - ATTRACT_TITLE, still);
  else drawTitle(ctx, now, today, eyes, still);
  return [];
}

/** The gold pill that says how to start. */
function callToPlay(ctx: Ctx, x: number, y: number, w: number, h: number, px: number, now: number, still: boolean): void {
  const s = still ? 1 : 1 + 0.02 * Math.sin(now * 5);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(s, s);
  ctx.fillStyle = '#ffcb1f';
  roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke();
  text(ctx, 'CLICK, TAP OR PRESS ANY KEY', 0, 3, px, INK, 'center', 900);
  ctx.restore();
}

function panel(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = INK;
  roundRect(ctx, x, y, w, h, 36);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();
}

/** The title: what to do in two pictures, and Nab trying to sneak past the scoreboard. */
function drawTitle(ctx: Ctx, now: number, today: Entry[], eyes: Entry[], still: boolean): void {
  drawBackdrop(ctx);
  drawFront(ctx, 0, now, still);
  inked(ctx, 'MAP CHECK', 88, 176, 206, '#ffffff', 'left', INK, 40);
  inked(ctx, 'Hands on the lane. Eyes on the map.', 96, 322, 60, '#ffe14d', 'left', INK, 14);

  // 1: the gold one.
  const y = 412, h = 380;
  panel(ctx, 90, y, 560, h);
  ctx.save();
  roundRect(ctx, 93, y + 3, 554, h - 6, 33);
  ctx.clip();
  ctx.fillStyle = '#aab8e8';
  ctx.fillRect(90, y, 560, 262);
  drawBug(ctx, 196, y + 158, 56, { t: still ? 0 : now, id: 1, big: false, hp: 0.5, hpMax: 100, ripe: false, left: 1, spoiled: false, hurt: 0, still });
  drawBug(ctx, 440, y + 138, 76, { t: still ? 0 : now, id: 0, big: false, hp: 0.2, hpMax: 100, ripe: true, left: 0.5, spoiled: false, hurt: 0, still });
  ctx.restore();
  text(ctx, 'It glows GOLD?', 370, y + 296, 44, '#ffe14d', 'center', 900);
  text(ctx, 'Click it!', 370, y + 344, 44, '#ffffff', 'center', 900);
  // 2: Nab on the map.
  panel(ctx, 690, y, 560, h);
  ctx.save();
  roundRect(ctx, 693, y + 3, 554, h - 6, 33);
  ctx.clip();
  ctx.fillStyle = '#123a72';
  ctx.fillRect(690, y, 560, 262);
  const p = still ? 0.5 : (now * 0.22) % 1;
  const nx = 780 + 250 * p, ny = y + 90 + 60 * p - (still ? 0 : Math.abs(Math.sin(now * 7)) * 10);
  ctx.setLineDash([14, 16]);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ff8a96';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  ctx.lineTo(1160, y + 180);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  circle(ctx, 1160, y + 180, 26);
  ctx.fill();
  ctx.fillStyle = '#1d8df0';
  circle(ctx, 1160, y + 180, 14);
  ctx.fill();
  text(ctx, 'YOU', 1160, y + 230, 30, '#ffffff', 'center', 900);
  drawMini(ctx, nx, ny, 168, 'sneak', 1);
  ctx.restore();
  text(ctx, 'Hunter on the map?', 970, y + 296, 44, '#ff8a96', 'center', 900);
  text(ctx, 'Click him first!', 970, y + 344, 44, '#ffffff', 'center', 900);

  callToPlay(ctx, 90, 836, 1160, 116, 60, now, still);
  inked(ctx, '90 seconds of split attention, for the Cloud9 × JetBrains booth', 670, 1006, 32, '#ffffff', 'center');

  // Today's board, with Nab behind it.
  const bx = 1340, by = 392, bw = 490;
  drawNab(ctx, bx + bw / 2, by - 92 + (still ? 0 : Math.sin(now * 1.3) * 12), 290, { mood: 'sneak', t: still ? 0.6 : now, grip: 1000 });
  panel(ctx, bx, by, bw, 620);
  drawPaws(ctx, bx + bw / 2, by + 2, 270);
  text(ctx, 'NAB, THE HUNTER', bx + bw / 2, by + 30, 25, '#ff9aa4', 'center', 900);
  const sample = (es: Entry[], sy: number) => { if (es.some(isSample)) text(ctx, SAMPLE_LABEL, bx + bw - 34, sy, 20, '#a9d4ff', 'right', 700); };
  text(ctx, "TODAY'S BEST", bx + 36, by + 88, 34, '#ffe14d', 'left', 900);
  sample(today, by + 90);
  list(ctx, today.slice(0, 5), bx + 36, by + 142, bw - 72, (e) => e.score.toLocaleString('en-US'), `Be the first on the board! The pro bot scores about ${PRO_PAR.toLocaleString('en-US')}.`);
  text(ctx, 'SHARPEST EYES', bx + 36, by + 420, 34, C.good, 'left', 900);
  sample(eyes, by + 422);
  list(ctx, eyes.slice(0, 3), bx + 36, by + 474, bw - 72, (e) => `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0}`, 'Nobody yet. Just how Nab likes it.');
}

/** Labels over the live demo: what the hands do, what the eyes do. */
function drawDemoLabels(ctx: Ctx, now: number, k: number, still: boolean): void {
  const bob = still ? 0 : Math.sin(now * 3) * 5;
  const a = clamp(k / 0.4);
  const tag = (x: number, y: number, w: number, title: string, sub: string, color: string) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = INK;
    roundRect(ctx, x, y + bob, w, 96, 30);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.stroke();
    text(ctx, title, x + 28, y + 50 + bob, 44, color, 'left', 900);
    text(ctx, sub, x + w - 28, y + 51 + bob, 31, '#ffffff', 'right', 700);
  };
  tag(180, 174, 580, 'HANDS', 'click the gold ones', '#ffe14d');
  tag(864, 896, 520, 'EYES', 'catch the hunter', '#ff8a96');
  // Arrow into the map.
  ctx.fillStyle = '#ff8a96';
  ctx.beginPath();
  ctx.moveTo(1392, 918 + bob);
  ctx.lineTo(1428, 944 + bob);
  ctx.lineTo(1392, 970 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ff4a55';
  roundRect(ctx, 1128, 44, 184, 80, 24);
  ctx.fill();
  text(ctx, 'DEMO', 1220, 72, 34, '#ffffff', 'center', 900);
  text(ctx, 'a bot is playing', 1220, 103, 21, '#ffffff', 'center', 700);
  callToPlay(ctx, 176, 944, 670, 88, 38, now, still);
}

function list(ctx: Ctx, entries: Entry[], x: number, y: number, w: number, val: (e: Entry) => string, empty: string): void {
  if (!entries.length) {
    para(ctx, empty, x, y, w, 30, '#c9ddf8');
    return;
  }
  entries.forEach((e, i) => {
    const yy = y + i * 52;
    text(ctx, `${i + 1}`, x, yy, 30, i === 0 ? '#ffe14d' : '#a9d4ff', 'left', 900);
    text(ctx, e.initials, x + 56, yy, 38, C.ink, 'left', 900);
    text(ctx, val(e), x + w, yy, 38, C.ink, 'right', 900);
  });
}

export function drawCountdown(ctx: Ctx, k: number, still: boolean, rival: Rival | null = null): void {
  // k: seconds since the countdown started (it lasts 2.4 s: 3, 2, 1, GO).
  ctx.fillStyle = `rgba(11, 35, 80, ${0.35 * (1 - clamp((k - 2) / 0.4))})`;
  ctx.fillRect(0, 0, W, H);
  const n = Math.floor(k / 0.6);
  const label = n < 3 ? String(3 - n) : 'GO!';
  const local = (k % 0.6) / 0.6;
  const s = still ? 1 : 1.25 - 0.25 * ease.out(clamp(local * 2.5));
  inked(ctx, label, 730, 470, 380 * s, n < 3 ? '#ffffff' : '#ffe14d', 'center', INK, 50);
  inked(ctx, 'Gold on the lane? Click it.', 730, 740, 64, '#ffe14d', 'center');
  inked(ctx, 'Hunter on the map? Click him.', 730, 826, 64, '#ff9aa4', 'center');
  // A duel: the player before you, and the score to beat. Same drones, same hunter moments, other cloud banks.
  if (rival) inked(ctx, `DUEL vs ${rival.initials} · ${rival.score.toLocaleString('en-US')} to beat`, 730, 940, 54, '#ffffff', 'center');
}

export interface CardState {
  result: Result;
  pro: Result | null; // the pro bot on the same seed
  lines: string[]; // coach lines shown on the card
  duel: string | null; // the duel line, when this run was a duel against the player before
  qr: boolean[][] | null; // take-home card link, once saved
  place: number; // today's place of this score
  eyesPlace: number;
  sample: boolean; // today's board holds made-up sample scores
  qualifies: boolean; // makes today's top 10 or sharpest-eyes top 5
  initials: string;
  saved: boolean;
  age: number; // seconds since the card opened
  autoIn: number; // seconds until the booth moves on
}

/** Nab's verdict on the run, in his own words. */
export function nabSays(r: Result): { mood: Mood; lines: [string, string] } {
  if (r.falseCalls >= GUESSING) return { mood: 'smug', lines: ["Guessing isn't", 'looking, friend.'] };
  if (!r.spotted) return { mood: 'smug', lines: ['You never saw me.', 'Not once!'] };
  const seen = r.spotted / r.hunters;
  if (seen >= 0.94) return { mood: 'startled', lines: ['How do you KEEP', 'seeing me?!'] };
  if (seen >= 0.7) return { mood: 'startled', lines: ['Hey! No fair', 'looking up!'] };
  return { mood: 'smug', lines: [`I got you ${r.caught} times.`, 'Same time later?'] };
}

export function drawCard(ctx: Ctx, s: CardState, now: number, still: boolean): Button[] {
  const r = s.result;
  ctx.fillStyle = 'rgba(11, 20, 60, 0.45)';
  ctx.fillRect(0, 0, W, H);
  const x = 160, y = 60, w = W - 320, h = H - 100;
  const k = still ? 1 : ease.outBack(clamp(s.age / 0.4));
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
  ctx.translate(-W / 2, -H / 2);
  panel(ctx, x, y, w, h);

  // Header: the title, what Nab thinks of it, and the score.
  ctx.fillStyle = '#1b74dc';
  ctx.save();
  roundRect(ctx, x + 3, y + 3, w - 6, 400, 33);
  ctx.clip();
  ctx.fillRect(x, y, w, 186);
  ctx.fillStyle = '#4fb4f5';
  for (const [cx, cr] of [[60, 60], [150, 84], [270, 70], [380, 92], [520, 74], [650, 90], [790, 70], [920, 96], [1060, 78], [1190, 92], [1320, 70], [1440, 88], [1550, 70]]) {
    circle(ctx, x + cx, y + 210, cr);
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.fillRect(x, y + 186, w, 260);
  const says = nabSays(r);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, 186);
  ctx.clip();
  drawNab(ctx, 1210, y + (says.mood === 'startled' ? 138 : 128), 148, { mood: says.mood, t: still ? 0 : now, look: says.mood === 'startled' ? -0.7 : 0, grip: 74 });
  ctx.restore();
  ctx.restore();
  inked(ctx, r.title.toUpperCase(), x + 56, y + 76, r.title.length > 9 ? 74 : 84, '#ffffff', 'left');
  inked(ctx, r.score > 0 ? `#${s.place} today${s.sample ? ` (with ${SAMPLE_LABEL})` : ''}` : 'Not on the board yet', x + 60, y + 144, 36, '#ffe14d', 'left');
  // His speech bubble.
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 800, y + 40, 286, 104, 26);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1080, y + 78);
  ctx.lineTo(1116, y + 98);
  ctx.lineTo(1080, y + 114);
  ctx.fill();
  says.lines.forEach((l, i) => text(ctx, l, 943, y + 74 + i * 38, 30, '#3d0a24', 'center', 900));
  inked(ctx, r.score.toLocaleString('en-US'), x + w - 56, y + 104, 128, '#ffe14d', 'right');
  inked(ctx, 'SCORE', x + w - 56, y + 30, 28, '#ffffff', 'right');

  // Two skill tiles.
  const tw2 = (w - 150) / 2;
  const tile = (tx: number, label: string, note: string, noteColor: string, big: string, sub: string, color: string) => {
    ctx.fillStyle = 'rgba(127, 208, 255, 0.13)';
    roundRect(ctx, tx, y + 210, tw2, 150, 26);
    ctx.fill();
    text(ctx, label, tx + 30, y + 244, 28, '#a9d4ff', 'left', 800);
    if (note) text(ctx, note, tx + tw2 - 28, y + 244, 26, noteColor, 'right', 800);
    text(ctx, big, tx + 30, y + 308, 76, color, 'left', 900);
    text(ctx, sub, tx + 62 + ctx.measureText(big).width, y + 312, 32, '#ffffff', 'left', 700);
  };
  const wrong = r.falseCalls ? `${r.falseCalls} wrong ${r.falseCalls === 1 ? 'call' : 'calls'} −${FALSE_CALL_EYES * r.falseCalls}` : '';
  tile(x + 56, 'EYES · hunters seen', wrong ? `${wrong} · rating ${r.awareness}` : `rating ${r.awareness}`, wrong ? '#ff9db0' : '#a9d4ff', `${r.spotted}/${r.hunters}`, r.spotted ? `seen, in ${r.avgSpot.toFixed(1)} s on average` : 'seen. Look bottom-right!', C.good);
  tile(x + 94 + tw2, 'HANDS · last hits', '', '', `${r.lastHits}/${r.ripeTotal}`, `${r.csPct}% · best combo ${r.bestCombo}`, '#ffe14d');

  // Timeline.
  const tx = x + 60, tw = w - 120, ty = y + 434;
  text(ctx, 'YOUR 90 SECONDS', tx, ty - 34, 26, '#a9d4ff', 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(tx, ty + 48, tw, 3);
  const X = (t: number) => tx + (t / RUN_SECONDS) * tw;
  for (const t of [0, 30, 60, 90]) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(X(t) - 1, ty + 40, 2, 18);
    text(ctx, clock(t), X(t), ty + 116, 22, '#a9d4ff', t === 0 ? 'left' : t === 90 ? 'right' : 'center', 700);
  }
  for (const hu of r.timeline.hunters) {
    const ok = hu.outcome === 'spotted';
    ctx.fillStyle = ok ? 'rgba(94, 240, 166, 0.85)' : C.hunter;
    roundRect(ctx, X(hu.spawnT), ty, Math.max(6, X(hu.endT) - X(hu.spawnT)), 30, 8);
    ctx.fill();
  }
  // The pro bot on the same seed: a white diamond where it saw each hunter.
  for (const hu of s.pro?.timeline.hunters ?? []) {
    if (hu.outcome !== 'spotted') continue;
    ctx.save();
    ctx.translate(X(hu.endT), ty + 15);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = C.panel;
    ctx.lineWidth = 3;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }
  for (const t of r.timeline.taken) {
    ctx.fillStyle = C.gold;
    ctx.fillRect(X(t) - 2, ty + 62, 4, 26);
  }
  for (const t of r.timeline.missed) {
    ctx.fillStyle = 'rgba(143, 168, 204, 0.6)';
    ctx.fillRect(X(t) - 2, ty + 62, 4, 14);
  }
  const legend: [string, string][] = [['you saw a hunter (bar = time to see him)', 'rgba(94, 240, 166, 0.85)'], ['he got you', C.hunter], ['pro bot saw it', '#ffffff'], ['last hit', C.gold], ['missed', 'rgba(143, 168, 204, 0.8)']];
  let lx = tx + tw;
  for (const [s2, c] of [...legend].reverse()) {
    text(ctx, s2, lx, ty - 34, 22, '#c9ddf8', 'right', 700);
    const wdt = ctx.measureText(s2).width;
    ctx.fillStyle = c;
    ctx.fillRect(lx - wdt - 22, ty - 42, 14, 14);
    lx -= wdt + 50;
  }

  // Coach lines.
  s.lines.forEach((line, i) => text(ctx, `▸  ${line}`, x + 60, y + 602 + i * 48, 32, '#ffffff', 'left', 700));
  if (s.duel) text(ctx, `▸  ${s.duel}`, x + 60, y + 602 + s.lines.length * 48, 30, '#ffe14d', 'left', 800);

  // Footer: initials or play again.
  const buttons: Button[] = [];
  const fy = 870;
  if (s.qualifies && !s.saved) {
    text(ctx, s.eyesPlace <= 5 && s.place > 10 ? `Eyes #${s.eyesPlace} today!` : `You're #${s.place} today!`, x + 70, fy - 42, 34, C.gold, 'left', 900);
    text(ctx, 'Your initials:', x + 70, fy, 28, C.ink, 'left', 800);
    for (let i = 0; i < 3; i++) {
      const bx = x + 70 + i * 86, by = fy + 30;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      roundRect(ctx, bx, by, 72, 80, 14);
      ctx.fill();
      ctx.strokeStyle = i === s.initials.length && Math.sin(now * 8) > 0 ? C.gold : C.panelLine;
      ctx.lineWidth = 3;
      ctx.stroke();
      text(ctx, s.initials[i] ?? '', bx + 36, by + 42, 52, C.ink, 'center', 900);
    }
    for (const b of initialsKeys()) buttons.push(button(ctx, b, b.id === 'ok' ? 'OK' : b.id === 'del' ? 'DEL' : b.id.slice(4), b.id === 'ok', 30));
    text(ctx, `saves in ${Math.ceil(s.autoIn)} s`, x + w - 60, fy + 128, 20, C.dim, 'right', 600);
  } else {
    if (s.saved && s.initials) text(ctx, `Saved as ${s.initials}. Check the board!`, x + 70, fy - 20, 34, C.good, 'left', 800);
    else text(ctx, 'Beat today\'s best: watch the map more, farm on the glow.', x + 70, fy - 20, 30, C.dim, 'left', 700);
    // With a QR: the code bottom-right.
    const qs = 190, qx = x + w - 60 - qs, qy = fy - 80;
    if (s.qr) {
      drawQr(ctx, s.qr, qx, qy, qs);
      text(ctx, 'Scan: take your card home', qx - 30, fy - 4, 26, C.gold, 'right', 800);
    }
    if (s.age > CARD_GUARD) buttons.push(button(ctx, AGAIN, 'PLAY AGAIN', true, 40));
    text(ctx, `next player in ${Math.ceil(s.autoIn)} s`, AGAIN.x + AGAIN.w + 30, AGAIN.y + AGAIN.h / 2, 24, C.dim, 'left', 600);
  }
  ctx.restore();
  return buttons;
}

/** A QR code on a white rounded square (its quiet zone). */
function drawQr(ctx: Ctx, m: boolean[][], x: number, y: number, size: number): void {
  const n = m.length, quiet = 3, px = size / (n + quiet * 2);
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, size, size, 14);
  ctx.fill();
  ctx.fillStyle = '#06122b';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (m[r][c]) ctx.fillRect(x + (c + quiet) * px, y + (r + quiet) * px, px + 0.4, px + 0.4);
  }
}

export function drawMute(ctx: Ctx, muted: boolean): Button {
  const b = { id: 'mute', x: 34, y: H - 82, w: 116, h: 56 };
  ctx.fillStyle = 'rgba(11, 35, 80, 0.88)';
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fill();
  ctx.fillStyle = muted ? C.dim : C.ink;
  const cx = b.x + 26, cy = b.y + 28;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy - 7);
  ctx.lineTo(cx - 4, cy - 7);
  ctx.lineTo(cx + 6, cy - 16);
  ctx.lineTo(cx + 6, cy + 16);
  ctx.lineTo(cx - 4, cy + 7);
  ctx.lineTo(cx - 12, cy + 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = muted ? C.hunter : C.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (muted) {
    ctx.moveTo(cx + 14, cy - 9);
    ctx.lineTo(cx + 30, cy + 9);
    ctx.moveTo(cx + 30, cy - 9);
    ctx.lineTo(cx + 14, cy + 9);
  } else {
    ctx.arc(cx + 8, cy, 12, -0.8, 0.8);
    ctx.moveTo(cx + 8 + 20 * Math.cos(-0.8), cy + 20 * Math.sin(-0.8));
    ctx.arc(cx + 8, cy, 20, -0.8, 0.8);
  }
  ctx.stroke();
  text(ctx, 'M', b.x + b.w - 24, cy + 1, 22, C.dim, 'center');
  return b;
}
