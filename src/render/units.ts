// The two teams on the bridge, drawn in code: your white-and-blue helper bots, and the storm bugs that come out of
// the gate. A bug that is ready for the last hit turns gold, and nothing else on the lane is ever gold.

import { LAST_HIT_DMG } from '../core/config.ts';
import { INK, circle, clamp, glow, roundRect, type Ctx } from './paint.ts';

const TAU = Math.PI * 2;

/** The soft shadow a hovering thing leaves on the bridge: it is what puts it in the scene. */
export function shadow(ctx: Ctx, x: number, y: number, w: number): void {
  ctx.fillStyle = 'rgba(20, 20, 70, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, w, w * 0.26, 0, 0, TAU);
  ctx.fill();
}

export type AllyMood = 'fight' | 'cheer' | 'scared';

export function drawAlly(ctx: Ctx, x: number, y: number, s: number, o: { t: number; mood: AllyMood; recoil: number }): void {
  const { t, mood, recoil } = o;
  ctx.save();
  ctx.translate(x - recoil * 12, y);
  ctx.scale(s, s);
  if (mood === 'cheer') ctx.rotate(Math.sin(t * 16) * 0.12);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  // Jet.
  ctx.fillStyle = '#7ff0ff';
  ctx.beginPath();
  ctx.moveTo(-18, 46);
  ctx.quadraticCurveTo(0, 88 + Math.sin(t * 9) * 8, 18, 46);
  ctx.fill();
  // Cannon arm, on the side of the fight.
  ctx.fillStyle = '#1d8df0';
  roundRect(ctx, 34 - recoil * 14, -2, 58, 30, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#bfe6ff';
  roundRect(ctx, 80 - recoil * 14, -8, 18, 42, 8);
  ctx.fill();
  ctx.stroke();
  // Body: a round white shell, shaded below, with a blue belt.
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, -58, -54, 116, 106, 50);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#c6dcf7';
  ctx.beginPath();
  ctx.ellipse(8, 58, 74, 32, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1d8df0';
  ctx.fillRect(-60, 24, 120, 12);
  ctx.restore();
  roundRect(ctx, -58, -54, 116, 106, 50);
  ctx.stroke();
  // Face screen.
  ctx.fillStyle = '#0d2a5c';
  roundRect(ctx, -34, -32, 82, 48, 22);
  ctx.fill();
  ctx.strokeStyle = '#6ff2ff';
  ctx.fillStyle = '#6ff2ff';
  ctx.lineWidth = 7;
  const blink = (t * 0.45 + x * 0.013) % 1 > 0.96;
  for (const ex of [-10, 26]) {
    if (mood === 'cheer') {
      ctx.beginPath();
      ctx.arc(ex, -4, 9, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (mood === 'scared') {
      circle(ctx, ex, -8, 11);
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, -8, 7.5, blink ? 1.5 : 11, 0, 0, TAU);
      ctx.fill();
    }
  }
  // Propeller cap.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.fillStyle = '#1d8df0';
  ctx.beginPath();
  ctx.arc(0, -48, 26, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -74);
  ctx.lineTo(0, -88);
  ctx.stroke();
  ctx.fillStyle = '#bfe6ff';
  ctx.beginPath();
  ctx.ellipse(0, -90, 12 + 28 * Math.abs(Math.cos(t * 7)), 7, 0, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

export interface BugLook {
  t: number;
  id: number;
  big: boolean;
  hp: number; // 0..1
  hpMax: number;
  ripe: boolean;
  /** How much of the gold moment is left, 1 → 0. */
  left: number;
  spoiled: boolean;
  /** 1 right after an ally shot lands, fading to 0. */
  hurt: number;
  still: boolean; // reduced motion
  /** A plain icon for the HUD: no rays, no health bar. */
  badge?: boolean;
}

const SKINS = [
  { body: '#d24ad8', dark: '#8f22b4', light: '#f59bf2' },
  { body: '#8a5bff', dark: '#5527c9', light: '#c3a8ff' },
  { body: '#f0529c', dark: '#ad2374', light: '#ffa6cd' },
];
const GOLD = { body: '#ffcb1f', dark: '#f08c00', light: '#fff6b8' };
const DULL = { body: '#8e97b5', dark: '#666f91', light: '#bcc3da' };
const LINE = '#2a0f45';

/** The gold moment's sunburst: a dark disc so it reads on any sky, then slow rays, then a ring that closes in. */
function sunburst(ctx: Ctx, r: number, t: number, left: number, still: boolean): void {
  glow(ctx, 0, 0, r * 2.7, 'rgba(255, 190, 20, 0.95)');
  ctx.save();
  if (!still) ctx.rotate(t * 0.9);
  ctx.fillStyle = '#fff3a6';
  ctx.beginPath();
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, len = r * (i % 2 ? 1.72 : 2.05);
    ctx.moveTo(Math.cos(a - 0.11) * r, Math.sin(a - 0.11) * r);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a + 0.11) * r, Math.sin(a + 0.11) * r);
  }
  ctx.fill();
  ctx.restore();
  // The ring shows how long the moment lasts: it closes on the bug, and then your allies take it.
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 13;
  circle(ctx, 0, 0, r * (1.12 + 0.55 * left));
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.stroke();
}

export function drawBug(ctx: Ctx, x: number, y: number, r: number, o: BugLook): void {
  const { t, ripe, spoiled, hp } = o;
  const skin = ripe ? GOLD : spoiled ? DULL : SKINS[o.id % SKINS.length];
  ctx.save();
  ctx.translate(x + (o.still ? 0 : Math.sin(t * 60) * o.hurt * r * 0.05), y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (ripe && !o.badge) sunburst(ctx, r, t, o.left, o.still);
  const lw = Math.max(5, r * 0.105);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = lw;
  // Wings.
  const flap = o.still ? 0.2 : Math.sin(t * 15 + o.id) * 0.32;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.72, -r * 0.3);
    ctx.rotate(side * (-0.55 + flap));
    ctx.fillStyle = ripe ? '#fff3b0' : 'rgba(226, 240, 255, 0.92)';
    ctx.beginPath();
    ctx.ellipse(side * r * 0.5, 0, r * 0.62, r * 0.27, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Horns.
  for (const side of [-1, 1]) {
    ctx.fillStyle = ripe ? '#fffbe0' : '#ffe9f7';
    ctx.beginPath();
    ctx.moveTo(side * r * 0.24, -r * 0.8);
    ctx.quadraticCurveTo(side * r * 0.4, -r * 1.25, side * r * (o.big ? 0.98 : 0.8), -r * (o.big ? 1.5 : 1.28));
    ctx.quadraticCurveTo(side * r * 0.9, -r * 0.92, side * r * 0.66, -r * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Body: a round shell, darker below, a shine above.
  circle(ctx, 0, 0, r * 0.94);
  ctx.fillStyle = skin.body;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = skin.dark;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 1.1, r * 0.55, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = skin.light;
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.62, r * 0.36, r * 0.17, -0.5, 0, TAU);
  ctx.fill();
  // Cracks as it wears down.
  if (!ripe && hp < 0.62) {
    ctx.lineWidth = lw * 0.55;
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -r * 0.85);
    ctx.lineTo(r * 0.36, -r * 0.55);
    ctx.lineTo(r * 0.62, -r * 0.42);
    ctx.lineTo(r * 0.55, -r * 0.1);
    if (hp < 0.42) {
      ctx.moveTo(-r * 0.9, r * 0.2);
      ctx.lineTo(-r * 0.6, r * 0.28);
      ctx.lineTo(-r * 0.66, r * 0.55);
      ctx.lineTo(-r * 0.36, r * 0.72);
    }
    ctx.stroke();
    ctx.lineWidth = lw;
  }
  ctx.restore();
  circle(ctx, 0, 0, r * 0.94);
  ctx.stroke();
  // One big eye, glaring at your bots; wide with fright when it glows gold.
  const er = r * (ripe ? 0.5 : 0.44), ex = -r * 0.1, ey = -r * 0.08;
  circle(ctx, ex, ey, er);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (spoiled) {
    ctx.lineWidth = lw * 0.9;
    ctx.beginPath();
    ctx.moveTo(ex - er * 0.45, ey - er * 0.45);
    ctx.lineTo(ex + er * 0.45, ey + er * 0.45);
    ctx.moveTo(ex + er * 0.45, ey - er * 0.45);
    ctx.lineTo(ex - er * 0.45, ey + er * 0.45);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#1b0730';
    circle(ctx, ex - er * (ripe ? 0 : 0.38), ey + er * 0.08, er * (ripe ? 0.26 : 0.46));
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    circle(ctx, ex - er * (ripe ? 0.08 : 0.52), ey - er * 0.08, er * (ripe ? 0.08 : 0.15));
    ctx.fill();
    if (!ripe) {
      ctx.fillStyle = skin.dark;
      ctx.beginPath();
      ctx.moveTo(ex - er * 1.3, ey - er * 0.2);
      ctx.lineTo(ex + er * 1.3, ey - er * 0.72);
      ctx.lineTo(ex + er * 1.3, ey - er * 1.4);
      ctx.lineTo(ex - er * 1.3, ey - er * 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = lw * 0.8;
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.lineWidth = lw * 0.85;
  circle(ctx, ex, ey, er);
  ctx.stroke();
  // Mouth.
  ctx.lineWidth = lw * 0.8;
  if (ripe) {
    ctx.fillStyle = LINE;
    ctx.beginPath();
    ctx.ellipse(-r * 0.06, r * 0.62, r * 0.13, r * 0.15, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, r * 0.58);
    ctx.lineTo(-r * 0.24, r * 0.48);
    ctx.lineTo(-r * 0.06, r * 0.6);
    ctx.lineTo(r * 0.12, r * 0.48);
    ctx.lineTo(r * 0.3, r * 0.58);
    ctx.stroke();
  }
  ctx.restore();

  // Health bar: the gold zone at the left end is where the last hit lives.
  if (ripe || o.badge) return;
  const bw = r * (o.big ? 1.9 : 1.65), bh = Math.max(12, r * 0.22), bx = x - bw / 2, by = y - r * (o.big ? 1.86 : 1.64);
  ctx.fillStyle = LINE;
  roundRect(ctx, bx - 5, by - 5, bw + 10, bh + 10, bh * 0.6);
  ctx.fill();
  const goldW = bw * (LAST_HIT_DMG / o.hpMax);
  ctx.fillStyle = spoiled ? '#59617f' : '#8a5a00';
  ctx.fillRect(bx, by, goldW, bh);
  ctx.fillStyle = spoiled ? '#a5adc6' : '#ff7ad1';
  ctx.fillRect(bx, by, Math.max(2, bw * clamp(hp)), bh);
  if (!spoiled) {
    ctx.fillStyle = '#ffcb1f';
    ctx.fillRect(bx + goldW - 2, by - 5, 5, bh + 10);
  }
}
