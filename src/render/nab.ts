// Nab, the hunter. One original character, drawn in code, used everywhere a hunter shows up: a round red sneak with
// big ears and a burglar's mask who hides inside a stolen cloud. Three moods carry the whole game: it sneaks across
// the map, it is smug when it gets you, and it is startled when you spot it.

import { circle, type Ctx } from './paint.ts';

export type Mood = 'sneak' | 'smug' | 'startled';

const RED = '#ff4a55', RED_DARK = '#c81e44', RED_LIGHT = '#ff8d84', LINE = '#3d0a24', MASK = '#4b1238';
const PUFF = '#ffffff', PUFF_SHADE = '#c9dcf6';

interface Look {
  mood: Mood;
  t: number; // seconds, for idle motion (pass a constant for a still)
  /** Where the pupils point, −1 (left) to 1 (right). Left out, the eyes wander as fits the mood. */
  look?: number;
  /** Show paws gripping an edge at this height below the head centre (in head units of 100), for peeking over things. */
  grip?: number;
  /** The body below the cloud. Off for busts and the map. */
  body?: boolean;
}

/** Circles as one shape with one outline: the outline pass first, then the fill, then a soft shade below. */
function puffs(ctx: Ctx, cs: readonly [number, number, number][], line: number): void {
  ctx.fillStyle = LINE;
  for (const [x, y, r] of cs) { circle(ctx, x, y, r + line); ctx.fill(); }
  ctx.fillStyle = PUFF_SHADE;
  for (const [x, y, r] of cs) { circle(ctx, x, y, r); ctx.fill(); }
  ctx.fillStyle = PUFF;
  for (const [x, y, r] of cs) { circle(ctx, x - r * 0.06, y - r * 0.16, r * 0.86); ctx.fill(); }
}

function ear(ctx: Ctx, side: 1 | -1, spread: number, len: number, bend: number): void {
  const tipX = side * (52 + spread), tipY = -62 - len;
  ctx.beginPath();
  ctx.moveTo(side * 12, -78);
  ctx.quadraticCurveTo(side * (18 + spread * 0.3), -90 - len * 0.55, tipX + side * bend, tipY);
  ctx.quadraticCurveTo(side * (104 + spread * 0.55), -70 - len * 0.35, side * 90, -34);
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(side * 36, -80);
  ctx.quadraticCurveTo(side * (38 + spread * 0.35), -88 - len * 0.45, tipX + side * bend * 0.7 - side * 4, tipY + len * 0.24);
  ctx.quadraticCurveTo(side * (84 + spread * 0.45), -72 - len * 0.26, side * 76, -58);
  ctx.closePath();
  ctx.fillStyle = '#ffb3a6';
  ctx.fill();
}

function paw(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.12, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth *= 0.7;
  for (const dx of [-0.36, 0.36]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * r, y + r * 0.25);
    ctx.lineTo(x + dx * r, y + r * 0.85);
    ctx.stroke();
  }
  ctx.lineWidth /= 0.7;
}

/** Draw Nab with the head centred on (x, y) and `size` px wide (ears and cloud reach further). */
export function drawNab(ctx: Ctx, x: number, y: number, size: number, o: Look): void {
  const { mood, t } = o;
  const s = size / 200;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 9;
  const startled = mood === 'startled', smug = mood === 'smug';
  const breathe = Math.sin(t * 2.6) * 2;

  if (o.body) {
    // Tail with a spark tip, then legs on tiptoe and a round belly.
    const wag = Math.sin(t * 3) * 10;
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(60, 150);
    ctx.bezierCurveTo(150, 170, 190, 110 + wag, 160, 50 + wag);
    ctx.stroke();
    ctx.strokeStyle = RED;
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(160, 60 + wag);
    ctx.lineTo(128, 26 + wag);
    ctx.lineTo(152, 22 + wag);
    ctx.lineTo(146, -14 + wag);
    ctx.lineTo(186, 28 + wag);
    ctx.lineTo(164, 32 + wag);
    ctx.closePath();
    ctx.fillStyle = RED;
    ctx.fill();
    ctx.stroke();
    const step = mood === 'sneak' ? Math.sin(t * 4) : 0;
    for (const side of [-1, 1] as const) {
      const lift = Math.max(0, side * step) * 16;
      ctx.fillStyle = RED_DARK;
      ctx.beginPath();
      ctx.ellipse(side * 40, 214 - lift, 32, 20, side * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.ellipse(0, 142, 78, 74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffc9b8';
    ctx.beginPath();
    ctx.ellipse(0, 152, 46, 48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ears: laid back when sneaking, cocked when smug, bolt upright when startled.
  if (startled) { ear(ctx, -1, 2, 158, 0); ear(ctx, 1, 2, 158, 0); }
  else if (smug) { ear(ctx, -1, 26, 118, 4); ear(ctx, 1, 50, 84, 26); }
  else { ear(ctx, -1, 48, 96 + breathe, 16); ear(ctx, 1, 48, 96 - breathe, 16); }

  // Head.
  const head = new Path2D();
  head.moveTo(0, -88);
  head.bezierCurveTo(74, -90, 112, -40, 108, 14);
  head.bezierCurveTo(104, 66, 58, 90, 0, 90);
  head.bezierCurveTo(-58, 90, -104, 66, -108, 14);
  head.bezierCurveTo(-112, -40, -74, -90, 0, -88);
  head.closePath();
  ctx.fillStyle = RED;
  ctx.fill(head);
  ctx.save();
  ctx.clip(head);
  ctx.fillStyle = RED_DARK;
  ctx.beginPath();
  ctx.ellipse(0, 104, 120, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = RED_LIGHT;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.ellipse(-34, -70, 46, 16, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // The burglar's mask, right across the face.
  ctx.fillStyle = MASK;
  ctx.beginPath();
  ctx.moveTo(-116, -34);
  ctx.quadraticCurveTo(-56, -52, 0, -26);
  ctx.quadraticCurveTo(56, -52, 116, -34);
  ctx.lineTo(116, 20);
  ctx.quadraticCurveTo(52, 44, 0, 14);
  ctx.quadraticCurveTo(-52, 44, -116, 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.stroke(head);

  // Eyes.
  const wander = o.look ?? (smug ? 0 : Math.max(-1, Math.min(1, Math.sin(t * 1.7) * 1.9)));
  const er = startled ? 40 : 31;
  for (const side of [-1, 1] as const) {
    const ex = side * 45, ey = startled ? -10 : -6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, er, startled ? er * 1.12 : er * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#22081c';
    const pr = startled ? 9 : 16;
    circle(ctx, ex + wander * (er - pr - 3), ey + (smug ? 5 : 2), pr);
    ctx.fill();
    if (!startled) {
      ctx.fillStyle = '#ffffff';
      circle(ctx, ex + wander * (er - pr - 3) - 5, ey - 3, 5);
      ctx.fill();
      // Lids: level and low when sneaking; when smug, one eyebrow goes up.
      const drop = smug ? (side < 0 ? 0.5 : 0.12) : 0.34;
      ctx.fillStyle = RED;
      ctx.beginPath();
      ctx.moveTo(ex - er - 4, ey - er - 6);
      ctx.lineTo(ex + er + 4, ey - er - 6);
      const inner = smug ? 0 : 10;
      ctx.lineTo(ex + er + 4, ey - er + 2 * er * drop + (side < 0 ? inner : -inner));
      ctx.lineTo(ex - er - 4, ey - er + 2 * er * drop + (side < 0 ? -inner : inner));
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.lineWidth = 9;
    }
    ctx.restore();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(ex, ey, er, startled ? er * 1.12 : er * 0.98, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 9;
  }

  // Mouth.
  if (startled) {
    ctx.fillStyle = LINE;
    ctx.beginPath();
    ctx.ellipse(0, 58, 17, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9aa0';
    ctx.beginPath();
    ctx.ellipse(0, 68, 11, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (smug) {
    ctx.fillStyle = '#ffffff';
    const grin = new Path2D();
    grin.moveTo(-54, 40);
    grin.quadraticCurveTo(6, 58, 66, 26);
    grin.quadraticCurveTo(44, 86, -4, 82);
    grin.quadraticCurveTo(-42, 78, -54, 40);
    grin.closePath();
    ctx.fill(grin);
    ctx.lineWidth = 5;
    for (const [tx, a, b] of [[-28, 48, 76], [-2, 51, 82], [24, 46, 78], [46, 38, 62]]) {
      ctx.beginPath();
      ctx.moveTo(tx, a);
      ctx.lineTo(tx, b);
      ctx.stroke();
    }
    ctx.lineWidth = 8;
    ctx.stroke(grin);
  } else {
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-24, 52);
    ctx.quadraticCurveTo(4, 66, 32, 44);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(12, 57);
    ctx.lineTo(19, 74);
    ctx.lineTo(28, 49);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.lineWidth = 9;

  // The stolen cloud: pulled up to the chin like a blanket, with a tuft on top as a hat.
  if (o.grip === undefined) {
    const lift = startled ? 16 : breathe;
    puffs(ctx, [[-98, 104 + lift, 34], [-52, 116 + lift, 42], [2, 122 + lift, 46], [56, 116 + lift, 42], [100, 102 + lift, 33]], 8);
    paw(ctx, -44, 88 + lift, 19);
    paw(ctx, 44, 88 + lift, 19);
  } else {
    paw(ctx, -128, o.grip, 32);
    paw(ctx, 128, o.grip, 32);
  }
  const hat = startled ? -74 - Math.abs(Math.sin(t * 5)) * 14 : 0;
  puffs(ctx, [[-26, -92 + hat, 20], [4, -104 + hat, 27], [33, -92 + hat, 19]], 8);

  if (startled) {
    // Sweat flying off.
    ctx.fillStyle = '#e3f6ff';
    ctx.lineWidth = 5;
    for (const [dx, dy, a] of [[-142, -40, -0.7], [146, -46, 0.7], [-152, 8, -1.2], [156, 4, 1.2]]) {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.quadraticCurveTo(13, 4, 0, 10);
      ctx.quadraticCurveTo(-13, 4, 0, -20);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Two big paws over an edge, on their own, so something can sit between them and the face. */
export function drawPaws(ctx: Ctx, x: number, y: number, size: number): void {
  const s = size / 200;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 9;
  paw(ctx, -122, 0, 32);
  paw(ctx, 122, 0, 32);
  ctx.restore();
}

/**
 * Nab at map size: the same head, with the mask, ears and eyes pushed up so it reads across a booth, on a white
 * sticker edge. Drawn once per mood into a small canvas and reused.
 */
const minis = new Map<string, HTMLCanvasElement>();
const MINI = 192;
export function drawMini(ctx: Ctx, x: number, y: number, size: number, mood: Mood, look = 0): void {
  const l = Math.round(look);
  const key = `${mood}|${l}`;
  let c = minis.get(key);
  if (!c) {
    const plain = document.createElement('canvas');
    plain.width = plain.height = MINI;
    const p = plain.getContext('2d')!;
    if (mood === 'startled') drawNab(p, MINI / 2, MINI * 0.68, MINI * 0.5, { mood, t: 0, look: l, grip: 1000 });
    else drawNab(p, MINI / 2, MINI * 0.62, MINI * 0.64, { mood, t: 0, look: l, grip: 1000 });
    c = document.createElement('canvas');
    c.width = c.height = MINI;
    const g = c.getContext('2d')!;
    // The sticker edge: the silhouette in white, stamped around a circle.
    for (let i = 0; i < 20; i++) g.drawImage(plain, Math.cos((i / 20) * Math.PI * 2) * 9, Math.sin((i / 20) * Math.PI * 2) * 9);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, MINI, MINI);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(plain, 0, 0);
    minis.set(key, c);
  }
  ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
}
