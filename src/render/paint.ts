// Drawing helpers and the palette. Everything is drawn in code (no image files, no Riot or Cloud9 artwork).

export const C = {
  skyTop: '#06122b',
  skyMid: '#0b2752',
  skyLow: '#16508f',
  c9: '#1ea7f2',
  c9Soft: '#7fd0ff',
  ink: '#f4f8ff',
  dim: '#8fa8cc',
  gold: '#ffc93c',
  goldHot: '#fff1b8',
  hunter: '#ff4d5e',
  hunterGlow: '#ff8a96',
  storm: '#3a2a63',
  stormDark: '#22183d',
  ember: '#ff8a3d',
  ally: '#e8f6ff',
  good: '#5ef0a6',
  panel: 'rgba(8, 26, 60, 0.92)',
  panelLine: 'rgba(127, 208, 255, 0.35)',
} as const;

export const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** The dark edge of friendly things, panels and text. */
export const INK = '#0b2350';

export type Ctx = CanvasRenderingContext2D;

export function font(ctx: Ctx, px: number, weight = 800): void {
  ctx.font = `${weight} ${px}px ${FONT}`;
}

export function text(ctx: Ctx, s: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'left', weight = 800): void {
  font(ctx, px, weight);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** Break a sentence into lines no wider than `max`, given a way to measure text (a single long word stays whole). */
export function wrapLines(measure: (s: string) => number, s: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > max) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Text that wraps inside a width; returns how many lines it took. */
export function para(ctx: Ctx, s: string, x: number, y: number, max: number, px: number, color: string, lead = 1.35, weight = 600): number {
  font(ctx, px, weight);
  const lines = wrapLines((w) => ctx.measureText(w).width, s, max);
  lines.forEach((l, i) => text(ctx, l, x, y + i * px * lead, px, color, 'left', weight));
  return lines.length;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** An `rgba(...)` colour at a share of its strength. */
const faded = (rgba: string, k: number): string => rgba.replace(/([\d.]+)\)$/, (_, a: string) => `${Number(a) * k})`);

/** A soft radial glow in an `rgba(...)` colour: one small sprite per colour, stretched to size (shadowBlur is too slow for a booth machine). */
const GLOW = 128;
const glowCache = new Map<string, HTMLCanvasElement>();
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  let g = glowCache.get(color);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = GLOW * 2;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(GLOW, GLOW, 0, GLOW, GLOW, GLOW);
    grad.addColorStop(0, color);
    grad.addColorStop(0.45, faded(color, 0.42));
    grad.addColorStop(1, faded(color, 0)); // the same colour at no strength: fading to black leaves a dirty ring
    c.fillStyle = grad;
    c.fillRect(0, 0, GLOW * 2, GLOW * 2);
    glowCache.set(color, g);
  }
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * alpha;
  ctx.drawImage(g, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = before;
}

/** Text with a thick dark edge, so it reads over the bright sky from across a booth. */
export function inked(ctx: Ctx, s: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'left', edge = INK, width = px * 0.2, weight = 900): void {
  font(ctx, px, weight);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  ctx.lineWidth = width;
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** A puffy cloud made of circles. */
export function cloud(ctx: Ctx, x: number, y: number, s: number, color: string, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 34 * s, 0, Math.PI * 2);
  ctx.arc(x + 40 * s, y - 14 * s, 42 * s, 0, Math.PI * 2);
  ctx.arc(x + 86 * s, y, 32 * s, 0, Math.PI * 2);
  ctx.arc(x + 44 * s, y + 14 * s, 36 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export const ease = {
  out: (k: number) => 1 - (1 - k) * (1 - k),
  outBack: (k: number) => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2),
  inOut: (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
};

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
