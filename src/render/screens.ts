// The booth screens around a run: attract (title + live demo), countdown, and the score card with the 90-second
// timeline, the coach lines and arcade initials. Each draw returns its buttons so the app can hit-test clicks.

import { H, LANE, RUN_SECONDS, W } from '../core/config.ts';
import { clock, type Result } from '../core/stats.ts';
import type { Entry } from '../booth/leaderboard.ts';
import { C, circle, clamp, ease, glow, roundRect, text, type Ctx } from './paint.ts';

export interface Button { id: string; x: number; y: number; w: number; h: number }

export const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function button(ctx: Ctx, b: Button, label: string, primary: boolean, px = 34): Button {
  ctx.fillStyle = primary ? C.c9 : 'rgba(127, 208, 255, 0.12)';
  roundRect(ctx, b.x, b.y, b.w, b.h, Math.min(24, b.h / 2));
  ctx.fill();
  ctx.strokeStyle = primary ? '#bfe7ff' : C.panelLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, px, primary ? '#04122b' : C.ink, 'center', 900);
  return b;
}

export function logo(ctx: Ctx, cx: number, cy: number, scale: number): void {
  // A little minimap with a hunter and a ping: the game's mark, drawn in code.
  const s = 84 * scale;
  ctx.fillStyle = '#0e3263';
  roundRect(ctx, cx - s / 2, cy - s / 2, s, s, 16 * scale);
  ctx.fill();
  ctx.strokeStyle = C.c9Soft;
  ctx.lineWidth = 4 * scale;
  ctx.stroke();
  ctx.fillStyle = C.ink;
  circle(ctx, cx + s * 0.08, cy + s * 0.22, 7 * scale);
  ctx.fill();
  ctx.save();
  ctx.translate(cx - s * 0.18, cy - s * 0.14);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = C.hunter;
  ctx.fillRect(-9 * scale, -9 * scale, 18 * scale, 18 * scale);
  ctx.restore();
  ctx.strokeStyle = C.good;
  ctx.lineWidth = 3 * scale;
  circle(ctx, cx - s * 0.18, cy - s * 0.14, 20 * scale);
  ctx.stroke();
}

/** Attract loop: 7 s of title card, then 11 s of the bot's live demo with labels on what to watch. */
export const ATTRACT_TITLE = 7;
export const ATTRACT_CYCLE = 18;

export function drawAttract(ctx: Ctx, now: number, age: number, today: Entry[], eyes: Entry[]): Button[] {
  const k = age % ATTRACT_CYCLE;
  const pulse = 0.55 + 0.45 * Math.sin(now * 4);
  if (k >= ATTRACT_TITLE) {
    drawDemoLabels(ctx, now, k - ATTRACT_TITLE);
    ctx.fillStyle = 'rgba(4, 12, 30, 0.8)';
    // Centred under the lane, clear of the minimap.
    const cx = LANE.x + LANE.w / 2;
    roundRect(ctx, cx - 520, H - 128, 1040, 84, 42);
    ctx.fill();
    ctx.globalAlpha = pulse;
    text(ctx, 'CLICK, TAP OR PRESS ANY KEY TO PLAY', cx, H - 85, 42, C.gold, 'center', 900);
    ctx.globalAlpha = 1;
    text(ctx, 'LIVE DEMO · a bot is playing', W / 2, 192, 26, C.dim, 'center', 800);
    return [];
  }
  const fade = Math.min(clamp(k / 0.4), clamp((ATTRACT_TITLE - k) / 0.4));
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(4, 12, 30, 0.84)';
  ctx.fillRect(0, 0, W, H);
  const x0 = 130;
  logo(ctx, x0 + 64, 250, 1.5);
  text(ctx, 'MAP CHECK', x0 + 150, 252, 150, C.ink, 'left', 900);
  text(ctx, 'Hands on the lane. Eyes on the map.', x0, 384, 54, C.c9Soft, 'left', 800);
  text(ctx, 'A 90-second split-attention drill for the Cloud9 × JetBrains booth', x0, 448, 30, C.dim, 'left', 600);
  const rows: [string, string, string][] = [
    ['1', 'Click a drone the moment it glows gold.', C.gold],
    ['2', 'Click red hunters on the map before they reach you.', C.hunter],
  ];
  rows.forEach(([n, s, color], i) => {
    const y = 560 + i * 82;
    ctx.fillStyle = color;
    circle(ctx, x0 + 26, y, 26);
    ctx.fill();
    text(ctx, n, x0 + 26, y + 1, 30, '#04122b', 'center', 900);
    text(ctx, s, x0 + 74, y, 38, C.ink, 'left', 700);
  });
  text(ctx, 'Pros check the map every few seconds while they farm. Can you?', x0, 750, 30, C.dim, 'left', 600);
  ctx.globalAlpha = fade * pulse;
  text(ctx, 'CLICK, TAP OR PRESS ANY KEY TO PLAY', x0, 860, 46, C.gold, 'left', 900);
  ctx.globalAlpha = fade;
  // Today's board.
  const bx = 1330, by = 150, bw = 500;
  ctx.fillStyle = 'rgba(127, 208, 255, 0.06)';
  roundRect(ctx, bx, by, bw, 780, 28);
  ctx.fill();
  ctx.strokeStyle = C.panelLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, "TODAY'S BEST", bx + 36, by + 56, 32, C.gold, 'left', 900);
  list(ctx, today.slice(0, 6), bx + 36, by + 116, bw - 72, (e) => e.score.toLocaleString('en-US'), 'Be the first on the board! The pro bot scores about 3,800.');
  text(ctx, 'SHARPEST EYES', bx + 36, by + 494, 32, C.good, 'left', 900);
  list(ctx, eyes.slice(0, 4), bx + 36, by + 554, bw - 72, (e) => `${e.stats.spotted ?? 0}/${e.stats.hunters ?? 0}`, 'Nobody yet.');
  ctx.globalAlpha = 1;
  return [];
}

/** Labels over the live demo: what the hands do, what the eyes do. */
function drawDemoLabels(ctx: Ctx, now: number, k: number): void {
  const a = clamp(k / 0.5);
  const bob = Math.sin(now * 3) * 6;
  ctx.globalAlpha = a;
  const tag = (x: number, y: number, title: string, sub: string, color: string) => {
    ctx.fillStyle = 'rgba(4, 12, 30, 0.82)';
    roundRect(ctx, x, y + bob, 470, 104, 22);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, title, x + 28, y + 36 + bob, 34, color, 'left', 900);
    text(ctx, sub, x + 28, y + 76 + bob, 26, C.ink, 'left', 700);
  };
  tag(130, 210, 'HANDS', 'Click drones when they glow gold', C.gold);
  tag(1420, 396, 'EYES', 'Click hunters before they land', C.hunter);
  // Arrow down into the map.
  ctx.strokeStyle = C.hunter;
  ctx.fillStyle = C.hunter;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(1575, 506 + bob);
  ctx.lineTo(1575, 596);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1561, 590);
  ctx.lineTo(1589, 590);
  ctx.lineTo(1575, 612);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

function list(ctx: Ctx, entries: Entry[], x: number, y: number, w: number, val: (e: Entry) => string, empty: string): void {
  if (!entries.length) {
    text(ctx, empty, x, y, 28, C.dim, 'left', 600);
    return;
  }
  entries.forEach((e, i) => {
    const yy = y + i * 54;
    text(ctx, `${i + 1}`, x, yy, 30, i === 0 ? C.gold : C.dim, 'left', 900);
    text(ctx, e.initials, x + 56, yy, 34, C.ink, 'left', 900);
    text(ctx, val(e), x + w, yy, 34, C.ink, 'right', 900);
  });
}

export function drawCountdown(ctx: Ctx, k: number): void {
  // k: seconds since the countdown started (it lasts 2.4 s: 3, 2, 1, GO).
  ctx.fillStyle = `rgba(4, 12, 30, ${0.5 * (1 - clamp((k - 2) / 0.4))})`;
  ctx.fillRect(0, 0, W, H);
  const n = Math.floor(k / 0.6);
  const label = n < 3 ? String(3 - n) : 'GO!';
  const local = (k % 0.6) / 0.6;
  ctx.globalAlpha = 1 - local * 0.6;
  text(ctx, label, W / 2 - 230, H / 2, 260 * (1.2 - 0.2 * ease.out(local)), n < 3 ? C.ink : C.gold, 'center', 900);
  ctx.globalAlpha = 1;
  text(ctx, 'Gold drone? Click it.', W / 2 - 230, H / 2 + 190, 40, C.gold, 'center', 800);
  text(ctx, 'Red hunter on the map? Click it.', W / 2 - 230, H / 2 + 244, 40, C.hunterGlow, 'center', 800);
}

export interface CardState {
  result: Result;
  pro: Result | null; // the pro bot on the same seed
  lines: string[]; // coach lines shown on the card
  qr: boolean[][] | null; // take-home card link, once saved
  place: number; // today's place of this score
  eyesPlace: number;
  qualifies: boolean; // makes today's top 10 or sharpest-eyes top 5
  initials: string;
  saved: boolean;
  age: number; // seconds since the card opened
  autoIn: number; // seconds until the booth moves on
}

export function drawCard(ctx: Ctx, s: CardState, now: number): Button[] {
  const r = s.result;
  ctx.fillStyle = 'rgba(4, 12, 30, 0.78)';
  ctx.fillRect(0, 0, W, H);
  const x = 160, y = 60, w = W - 320, h = H - 120;
  const k = ease.outBack(clamp(s.age / 0.4));
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
  ctx.translate(-W / 2, -H / 2);
  ctx.fillStyle = '#081a3a';
  roundRect(ctx, x, y, w, h, 34);
  ctx.fill();
  ctx.strokeStyle = C.panelLine;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header: title and score.
  glow(ctx, x + 260, y + 110, 180, 'rgba(30,167,242,0.35)');
  text(ctx, r.title.toUpperCase(), x + 70, y + 86, 76, C.ink, 'left', 900);
  text(ctx, r.score > 0 ? `#${s.place} today` : 'Not on the board yet', x + 74, y + 150, 32, C.c9Soft, 'left', 800);
  text(ctx, 'SCORE', x + w - 70, y + 66, 26, C.dim, 'right');
  text(ctx, String(r.score), x + w - 70, y + 126, 92, C.gold, 'right', 900);

  // Two skill tiles.
  const tile = (tx: number, label: string, big: string, sub: string, color: string) => {
    ctx.fillStyle = 'rgba(127, 208, 255, 0.07)';
    roundRect(ctx, tx, y + 200, (w - 180) / 2, 150, 24);
    ctx.fill();
    text(ctx, label, tx + 34, y + 238, 26, C.dim, 'left', 800);
    text(ctx, big, tx + 34, y + 298, 64, color, 'left', 900);
    text(ctx, sub, tx + 34 + Math.max(220, ctx.measureText(big).width + 60), y + 300, 30, C.ink, 'left', 700);
  };
  tile(x + 60, 'EYES · hunters seen', `${r.spotted}/${r.hunters}`, r.spotted ? `seen ${r.avgSpot.toFixed(1)} s after they appeared` : 'look bottom-right next time', C.good);
  tile(x + 120 + (w - 180) / 2, 'HANDS · last hits', `${r.lastHits}/${r.ripeTotal}`, `${r.csPct}% · best combo ${r.bestCombo}`, C.gold);

  // Timeline.
  const tx = x + 60, tw = w - 120, ty = y + 430;
  text(ctx, 'YOUR 90 SECONDS', tx, ty - 34, 24, C.dim, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(tx, ty + 48, tw, 3);
  const X = (t: number) => tx + (t / RUN_SECONDS) * tw;
  for (const t of [0, 30, 60, 90]) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(X(t) - 1, ty + 40, 2, 18);
    text(ctx, clock(t), X(t), ty + 132, 20, C.dim, t === 0 ? 'left' : t === 90 ? 'right' : 'center', 700);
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
  const legend: [string, string][] = [['you saw a hunter (bar = time to see it)', 'rgba(94, 240, 166, 0.85)'], ['got you', C.hunter], ['pro bot saw it', '#ffffff'], ['last hit', C.gold], ['missed', 'rgba(143, 168, 204, 0.8)']];
  let lx = tx + tw;
  for (const [s2, c] of [...legend].reverse()) {
    text(ctx, s2, lx, ty - 34, 20, C.dim, 'right', 700);
    const wdt = ctx.measureText(s2).width;
    ctx.fillStyle = c;
    ctx.fillRect(lx - wdt - 22, ty - 42, 14, 14);
    lx -= wdt + 50;
  }

  // Coach lines.
  s.lines.forEach((line, i) => text(ctx, `▸  ${line}`, x + 70, y + 610 + i * 46, 30, C.ink, 'left', 700));

  // Footer: initials or play again.
  const buttons: Button[] = [];
  const fy = y + h - 150;
  if (s.qualifies && !s.saved) {
    text(ctx, s.eyesPlace <= 5 && s.place > 10 ? `Sharpest eyes #${s.eyesPlace} today! Your initials:` : `You're #${s.place} today! Your initials:`, x + 70, fy - 58, 34, C.gold, 'left', 900); // above the key rows, which start at fy - 22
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
    const kx = x + 380, ky = fy - 22, kw = 66, kh = 60;
    KEYS.forEach((L, i) => {
      const b = { id: `key:${L}`, x: kx + (i % 13) * (kw + 8), y: ky + Math.floor(i / 13) * (kh + 8), w: kw, h: kh };
      buttons.push(button(ctx, b, L, false, 30));
    });
    buttons.push(button(ctx, { id: 'del', x: kx + 13 * (kw + 8), y: ky, w: 120, h: kh }, 'DEL', false, 26));
    buttons.push(button(ctx, { id: 'ok', x: kx + 13 * (kw + 8), y: ky + kh + 8, w: 120, h: kh }, 'OK', true, 30));
    text(ctx, `saves in ${Math.ceil(s.autoIn)} s`, x + w - 60, fy + 128, 20, C.dim, 'right', 600);
  } else {
    if (s.saved && s.initials) text(ctx, `Saved as ${s.initials}. Check the board!`, x + 70, fy + 60, 34, C.good, 'left', 800);
    else text(ctx, 'Beat today\'s best: watch the map more, farm on the glow.', x + 70, fy + 60, 30, C.dim, 'left', 700);
    // With a QR: the code bottom-right, PLAY AGAIN to its left.
    const qs = 190, qx = x + w - 60 - qs, qy = fy - 80;
    const ax = s.qr ? qx - 30 - 330 : x + w - 420, aw = s.qr ? 330 : 350;
    if (s.qr) {
      drawQr(ctx, s.qr, qx, qy, qs);
      text(ctx, 'Scan: take your card home', qx - 30, fy - 4, 26, C.gold, 'right', 800);
    }
    if (s.age > 1.2) buttons.push(button(ctx, { id: 'again', x: ax, y: fy + 20, w: aw, h: 84 }, 'PLAY AGAIN', true, 38));
    text(ctx, `next player in ${Math.ceil(s.autoIn)} s`, ax + aw / 2, fy + 124, 20, C.dim, 'center', 600);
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
  ctx.fillStyle = 'rgba(6, 18, 43, 0.6)';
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
