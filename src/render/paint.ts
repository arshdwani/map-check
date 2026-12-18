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
  panel: 'rgba(6, 18, 43, 0.82)',
  panelLine: 'rgba(127, 208, 255, 0.35)',
} as const;

export const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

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

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** A soft radial glow, cached per colour and size (shadowBlur is too slow for a booth machine at 60 fps). */
const glowCache = new Map<string, HTMLCanvasElement>();
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  const size = Math.ceil(r);
  const key = `${color}|${size}`;
  let g = glowCache.get(key);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = size * 2;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(size, size, 0, size, size, size);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, size * 2, size * 2);
    glowCache.set(key, g);
  }
  ctx.globalAlpha = alpha;
  ctx.drawImage(g, x - size, y - size);
  ctx.globalAlpha = 1;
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
