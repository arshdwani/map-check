// The place: a stone bridge above a sea of clouds, your home tower at the left end and the storm gate at the right.
// The still parts are painted once per time of day into an off-screen canvas; a run fades from day to dusk to storm.

import { H, OVERTIME_AT, W } from '../core/config.ts';
import { circle, clamp, roundRect, type Ctx } from './paint.ts';

interface Light {
  sky: [string, string, string];
  sun: string;
  halo: string;
  isle: [string, string];
  cloud: string;
  cloudShade: string;
  turf: [string, string];
  stone: [string, string];
  joint: string;
  rock: [string, string];
}

const DAY: Light = {
  sky: ['#1b74dc', '#4fb4f5', '#c4edff'], sun: '#ffffff', halo: 'rgba(255, 255, 255, 0.75)',
  isle: ['#86c9ee', '#5fa3d6'], cloud: '#ffffff', cloudShade: '#c4def8',
  turf: ['#8be3b4', '#4fc08f'], stone: ['#c9d3f3', '#aab8e8'], joint: 'rgba(76, 92, 170, 0.32)', rock: ['#7f76b8', '#4a4183'],
};
const DUSK: Light = {
  sky: ['#33278a', '#a548a8', '#ff9a86'], sun: '#ffe3cf', halo: 'rgba(255, 190, 160, 0.8)',
  isle: ['#9a5fae', '#743f94'], cloud: '#ffd3d9', cloudShade: '#e08fb6',
  turf: ['#6cc0a6', '#3d8f86'], stone: ['#aeb0e6', '#8488cf'], joint: 'rgba(60, 40, 130, 0.35)', rock: ['#6a4f9c', '#3b2a6b'],
};
const STORM: Light = {
  sky: ['#170c3a', '#45195f', '#c23a5c'], sun: '#ff8a7a', halo: 'rgba(255, 90, 90, 0.6)',
  isle: ['#4d2a6b', '#351a52'], cloud: '#6f72b4', cloudShade: '#474684',
  turf: ['#3f9aa0', '#246878'], stone: ['#7488c8', '#4c5a99'], joint: 'rgba(16, 18, 80, 0.45)', rock: ['#3d3a86', '#211d52'],
};

const baked = new Map<Light, HTMLCanvasElement>();
const fluffs = new Map<Light, HTMLCanvasElement>();

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function vertical(b: Ctx, y0: number, y1: number, ...stops: string[]): CanvasGradient {
  const g = b.createLinearGradient(0, y0, 0, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

/** A cumulus: round puffs on a flat base, lit from above. */
function cumulus(b: Ctx, x: number, y: number, s: number, l: Light): void {
  const cs: [number, number, number][] = [[-150, -30, 46], [-92, -62, 62], [-20, -88, 80], [62, -66, 66], [126, -34, 50], [0, -34, 60]];
  b.save();
  b.translate(x, y);
  b.scale(s, s);
  b.fillStyle = l.cloudShade;
  for (const [cx, cy, r] of cs) { circle(b, cx, cy, r); b.fill(); }
  roundRect(b, -196, -40, 372, 58, 29);
  b.fill();
  b.beginPath();
  for (const [cx, cy, r] of cs) { b.moveTo(cx + r * 0.9, cy - 12); b.arc(cx, cy - 12, r * 0.9, 0, Math.PI * 2); }
  b.fillStyle = l.cloud;
  b.fill();
  b.restore();
}

function isle(b: Ctx, x: number, y: number, s: number, l: Light): void {
  b.save();
  b.translate(x, y);
  b.scale(s, s);
  b.fillStyle = l.isle[1];
  b.beginPath();
  b.moveTo(-110, 0);
  b.quadraticCurveTo(-60, 70, -18, 118);
  b.quadraticCurveTo(4, 150, 24, 110);
  b.quadraticCurveTo(70, 66, 112, 0);
  b.closePath();
  b.fill();
  b.fillStyle = l.isle[0];
  b.beginPath();
  b.ellipse(0, 0, 114, 22, 0, 0, Math.PI * 2);
  b.fill();
  for (const [tx, th] of [[-56, 54], [-24, 78], [38, 62], [64, 40]]) {
    b.beginPath();
    b.moveTo(tx - 20, 0);
    b.lineTo(tx, -th);
    b.lineTo(tx + 20, 0);
    b.fill();
  }
  b.restore();
}

const BACK = 352, FRONT = 905; // the bridge's far and near edges

function bake(l: Light): HTMLCanvasElement {
  const have = baked.get(l);
  if (have) return have;
  const [c, b] = canvas(W, H);
  b.fillStyle = vertical(b, 0, 420, ...l.sky);
  b.fillRect(0, 0, W, H);
  // A big low sun behind the bridge.
  const g = b.createRadialGradient(1010, 300, 60, 1010, 300, 520);
  g.addColorStop(0, l.halo);
  g.addColorStop(0.5, l.halo.replace(/[\d.]+\)$/, '0.2)'));
  g.addColorStop(1, l.halo.replace(/[\d.]+\)$/, '0)'));
  b.fillStyle = g;
  b.fillRect(300, 0, 1500, 700);
  b.fillStyle = l.sun;
  circle(b, 1010, 300, 118);
  b.fill();
  isle(b, 470, 250, 0.62, l);
  isle(b, 1300, 236, 0.5, l);
  isle(b, 1690, 300, 0.95, l);
  // The far sea of clouds.
  for (const [x, y, s] of [[180, 330, 0.8], [430, 372, 0.7], [700, 360, 0.62], [930, 384, 0.8], [1200, 366, 0.7], [1500, 420, 0.95], [1720, 440, 1], [1900, 470, 1.15]]) cumulus(b, x, y, s, l);
  b.fillStyle = l.cloudShade;
  b.fillRect(0, 372, W, H);
  b.fillStyle = vertical(b, 372, H, l.cloudShade, l.cloud);
  b.fillRect(0, 372, W, H);
  for (const [x, y, s] of [[1560, 600, 1.1], [1840, 700, 1.4], [1560, 820, 1.3], [1800, 960, 1.5]]) cumulus(b, x, y, s, l);

  // The bridge: rock below, turf edges, stone slabs in perspective.
  b.fillStyle = vertical(b, FRONT, 1060, l.rock[0], l.rock[1]);
  b.beginPath();
  b.moveTo(-20, FRONT - 10);
  b.lineTo(1500, FRONT - 10);
  b.quadraticCurveTo(1460, 990, 1330, 1000);
  b.quadraticCurveTo(1240, 1064, 1090, 1010);
  b.quadraticCurveTo(900, 1052, 780, 1000);
  b.quadraticCurveTo(560, 1074, 400, 1012);
  b.quadraticCurveTo(200, 1062, -20, 1004);
  b.closePath();
  b.fill();
  b.fillStyle = 'rgba(255, 255, 255, 0.10)';
  for (const [x, y, w] of [[120, 940, 90], [420, 960, 130], [760, 936, 100], [1060, 964, 120], [1300, 940, 80]]) {
    roundRect(b, x, y, w, 14, 7);
    b.fill();
  }
  const deck = (inset: number, fill: CanvasGradient | string) => {
    b.fillStyle = fill;
    b.beginPath();
    b.moveTo(-20, BACK + inset);
    b.lineTo(1400 - inset, BACK + inset);
    b.quadraticCurveTo(1500 - inset, BACK + 30 + inset, 1520 - inset, FRONT - inset * 0.9);
    b.lineTo(-20, FRONT - inset * 0.9);
    b.closePath();
    b.fill();
  };
  deck(0, vertical(b, BACK, FRONT, l.turf[0], l.turf[1]));
  // Tufts along the near edge.
  b.fillStyle = l.turf[1];
  b.beginPath();
  for (let x = -10; x < 1520; x += 46) {
    b.moveTo(x, FRONT - 6);
    b.quadraticCurveTo(x + 23, FRONT + 34 + ((x * 7) % 13), x + 46, FRONT - 6);
  }
  b.fill();
  deck(38, vertical(b, BACK, FRONT, l.stone[0], l.stone[1]));
  b.save();
  b.beginPath();
  b.moveTo(-20, BACK + 38);
  b.lineTo(1362, BACK + 38);
  b.quadraticCurveTo(1462, BACK + 68, 1482, FRONT - 34);
  b.lineTo(-20, FRONT - 34);
  b.closePath();
  b.clip();
  b.strokeStyle = l.joint;
  b.lineWidth = 4;
  const rows = [470, 570, 690, 830];
  b.beginPath();
  for (const y of rows) { b.moveTo(-20, y); b.lineTo(1520, y); }
  // Slab joints lean towards one far point, a new offset each row.
  const edges = [BACK, ...rows, FRONT];
  for (let i = 0; i < edges.length - 1; i++) {
    for (let k = -14; k < 14; k++) {
      const u = (k + (i % 2) * 0.5) * 210;
      const at = (y: number) => 760 + u * ((y + 420) / 1000);
      b.moveTo(at(edges[i]), edges[i]);
      b.lineTo(at(edges[i + 1]), edges[i + 1]);
    }
  }
  b.stroke();
  // Light pooling where the fight is.
  const pool = b.createRadialGradient(960, 600, 60, 960, 600, 620);
  pool.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
  pool.addColorStop(1, 'rgba(255, 255, 255, 0)');
  b.fillStyle = pool;
  b.fillRect(0, BACK, 1520, FRONT);
  b.restore();
  baked.set(l, c);
  return c;
}

/** Home: what you are defending, at the left end of the bridge. */
let home: HTMLCanvasElement | null = null;
function tower(ctx: Ctx): void {
  if (!home) {
    const [c, b] = canvas(240, 460);
    paintTower(b);
    home = c;
  }
  ctx.drawImage(home, 0, 0);
}

function paintTower(b: Ctx): void {
  b.save();
  b.translate(86, 400);
  b.strokeStyle = '#0b2350';
  b.lineWidth = 8;
  b.lineJoin = 'round';
  b.fillStyle = 'rgba(20, 20, 70, 0.25)';
  b.beginPath();
  b.ellipse(10, 6, 120, 26, 0, 0, Math.PI * 2);
  b.fill();
  b.fillStyle = '#ffffff';
  b.beginPath();
  b.moveTo(-62, 0);
  b.lineTo(-46, -150);
  b.lineTo(46, -150);
  b.lineTo(62, 0);
  b.closePath();
  b.fill();
  b.save();
  b.clip();
  b.fillStyle = '#c6dcf7';
  b.fillRect(14, -160, 60, 170);
  b.restore();
  b.stroke();
  b.fillStyle = '#1d8df0';
  b.beginPath();
  b.moveTo(-74, -146);
  b.lineTo(0, -222);
  b.lineTo(74, -146);
  b.closePath();
  b.fill();
  b.stroke();
  b.fillStyle = '#0d2a5c';
  b.beginPath();
  b.arc(0, -26, 22, Math.PI, 0);
  b.lineTo(22, 0);
  b.lineTo(-22, 0);
  b.closePath();
  b.fill();
  b.stroke();
  b.fillStyle = '#6ff2ff';
  b.lineWidth = 6;
  circle(b, 0, -100, 17);
  b.fill();
  b.stroke();
  b.restore();
}

/** One drifting cloud, baked per light so it can slide across the front cheaply. */
export function fluff(l: Light = DAY): HTMLCanvasElement {
  let c = fluffs.get(l);
  if (!c) {
    const [cv, b] = canvas(440, 220);
    cumulus(b, 226, 190, 1, l);
    fluffs.set(l, c = cv);
  }
  return c;
}

/** How far the light has turned, by run clock: day, then dusk as the last 30 s begin, then the storm. */
export function lightAt(t: number): { dusk: number; storm: number } {
  return { dusk: clamp((t - (OVERTIME_AT - 3)) / 4), storm: clamp((t - (OVERTIME_AT + 10)) / 5) };
}

/** Only the still backdrop, for the title screen. */
export function drawBackdrop(ctx: Ctx): void {
  ctx.drawImage(bake(DAY), 0, 0);
}

export function drawWorld(ctx: Ctx, t: number, now: number, still: boolean): void {
  const { dusk, storm } = lightAt(t);
  const layers: [Light, number][] = storm >= 1 ? [[STORM, 1]] : storm > 0 ? [[DUSK, 1], [STORM, storm]] : dusk >= 1 ? [[DUSK, 1]] : dusk > 0 ? [[DAY, 1], [DUSK, dusk]] : [[DAY, 1]];
  for (const [l, a] of layers) {
    ctx.globalAlpha = a;
    ctx.drawImage(bake(l), 0, 0);
  }
  ctx.globalAlpha = 1;
  const l = storm > 0.5 ? STORM : dusk > 0.5 ? DUSK : DAY;
  const wind = still ? 0 : now * (14 + 40 * storm);
  // High clouds, behind everything.
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 4; i++) ctx.drawImage(fluff(l), ((i * 560 + wind * (0.6 + i * 0.15)) % (W + 460)) - 450, 150 + (i % 2) * 54, 250, 125);
  ctx.globalAlpha = 1;
  tower(ctx);
  gate(ctx, now, still, storm);
}

/** Clouds in front of the bridge's rock face, and rain in the storm. Drawn over the fight's lower edge. */
export function drawFront(ctx: Ctx, t: number, now: number, still: boolean): void {
  const { dusk, storm } = lightAt(t);
  const l = storm > 0.5 ? STORM : dusk > 0.5 ? DUSK : DAY;
  const wind = still ? 0 : now * (22 + 60 * storm);
  for (let i = 0; i < 6; i++) ctx.drawImage(fluff(l), ((i * 400 + wind) % (W + 480)) - 460, 936 + (i % 2) * 26, 440, 220);
  if (storm > 0 && !still) {
    ctx.strokeStyle = `rgba(200, 215, 255, ${0.35 * storm})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 46; i++) {
      const x = (i * 263 + now * 520) % (W + 200), y = (i * 397 + now * 1500) % (H + 120) - 80;
      ctx.moveTo(W + 60 - x, y);
      ctx.lineTo(W + 60 - x - 18, y + 52);
    }
    ctx.stroke();
  }
}

/** The storm gate: a ring of dark cloud with a violet swirl, where the bugs come from. */
function gate(ctx: Ctx, now: number, still: boolean, storm: number): void {
  ctx.save();
  ctx.translate(1452, 372);
  const r = 88 + 10 * storm;
  ctx.fillStyle = '#2a0f45';
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (still ? 0 : now * 0.35);
    circle(ctx, Math.cos(a) * r, Math.sin(a) * r, 36 + (i % 3) * 7);
    ctx.fill();
  }
  ctx.fillStyle = '#5b2a94';
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (still ? 0 : now * 0.35);
    circle(ctx, Math.cos(a) * r - 4, Math.sin(a) * r - 8, 26 + (i % 3) * 6);
    ctx.fill();
  }
  ctx.fillStyle = '#1b0730';
  circle(ctx, 0, 0, r - 12);
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineWidth = 9;
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = ['#ff7ad1', '#b07bff', '#7f4dff', '#ff9ae0'][i];
    ctx.beginPath();
    const a = (still ? 0 : -now * (1.1 + i * 0.25)) + i * 1.7;
    ctx.arc(0, 0, 16 + i * 15, a, a + 2.4);
    ctx.stroke();
  }
  ctx.restore();
}

/** The curtain that closes over the lane when Nab gets you: comic rays with a frame of cloud, painted once. */
export const CURTAIN = { w: 1920, h: 930 } as const;
let curtainCv: HTMLCanvasElement | null = null;
export function curtain(): HTMLCanvasElement {
  if (curtainCv) return curtainCv;
  const { w, h } = CURTAIN;
  const [c, b] = canvas(w, h);
  b.fillStyle = '#5bb6f7';
  b.fillRect(0, 60, w, h);
  b.fillStyle = '#8fd0ff';
  b.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    b.moveTo(470, 520);
    b.lineTo(470 + Math.cos(a) * 1500, 520 + Math.sin(a) * 1500);
    b.lineTo(470 + Math.cos(a + 0.175) * 1500, 520 + Math.sin(a + 0.175) * 1500);
  }
  b.fill();
  b.clearRect(0, 0, w, 60);
  for (const [x, y, s] of [[60, 130, 1.05], [420, 96, 0.9], [760, 110, 1], [1110, 92, 0.9], [1440, 120, 1.05], [1780, 130, 1], [1940, 420, 0.9], [-20, 460, 0.95], [-30, 760, 1.1]]) cumulus(b, x, y, s, DAY);
  curtainCv = c;
  return c;
}

/** Paint every backdrop up front, and put each on the screen once, so no frame of a run has to paint or upload one. */
export function warmWorld(ctx: Ctx): void {
  for (const l of [DAY, DUSK, STORM]) { ctx.drawImage(bake(l), 0, 0); ctx.drawImage(fluff(l), 0, 0); }
  ctx.drawImage(curtain(), 0, 0);
}
