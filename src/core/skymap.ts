// The minimap's world: an original sky archipelago. Coordinates are normalised to the map square (0..1), so the
// same geometry drives the renderer, hit-testing and the tests. Hunters leave a cloud bank and fly a curved route
// to the player's spot on the south bridge.

export interface Pt {
  x: number;
  y: number;
}

export interface Island {
  x: number;
  y: number;
  r: number;
  home?: 'ally' | 'enemy';
}

export const PLAYER: Pt = { x: 0.5, y: 0.8 };

export const ISLANDS: readonly Island[] = [
  { x: 0.15, y: 0.84, r: 0.11, home: 'ally' },
  { x: 0.86, y: 0.16, r: 0.11, home: 'enemy' },
  { x: 0.5, y: 0.47, r: 0.1 },
  { x: 0.2, y: 0.38, r: 0.075 },
  { x: 0.79, y: 0.6, r: 0.08 },
  { x: 0.84, y: 0.86, r: 0.06 },
  { x: 0.45, y: 0.13, r: 0.06 },
];

/** Bridges between islands (indices into ISLANDS); the south bridge 0–5 is the player's lane. */
export const BRIDGES: readonly [number, number][] = [
  [0, 5], [0, 3], [3, 6], [6, 1], [1, 4], [4, 5], [3, 2], [2, 4], [2, 0], [2, 1],
];

/** Cloud banks: where hunters appear. Each has a control point that bends its route to the player. */
export const BANKS: readonly { at: Pt; bend: Pt }[] = [
  { at: { x: 0.08, y: 0.58 }, bend: { x: 0.2, y: 0.78 } },
  { at: { x: 0.33, y: 0.62 }, bend: { x: 0.32, y: 0.78 } },
  { at: { x: 0.66, y: 0.66 }, bend: { x: 0.64, y: 0.8 } },
  { at: { x: 0.94, y: 0.72 }, bend: { x: 0.76, y: 0.74 } },
  { at: { x: 0.36, y: 0.3 }, bend: { x: 0.34, y: 0.6 } },
  { at: { x: 0.66, y: 0.33 }, bend: { x: 0.68, y: 0.58 } },
  { at: { x: 0.95, y: 0.42 }, bend: { x: 0.66, y: 0.84 } },
  { at: { x: 0.06, y: 0.24 }, bend: { x: 0.36, y: 0.92 } },
];

export interface Route {
  pts: Pt[];
  /** Cumulative length at each point; the last value is the total. */
  cum: number[];
}

const SAMPLES = 32;

export function routeFrom(bank: number): Route {
  const { at, bend } = BANKS[bank];
  const pts: Pt[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const k = i / SAMPLES;
    const a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c = k * k;
    pts.push({ x: a * at.x + b * bend.x + c * PLAYER.x, y: a * at.y + b * bend.y + c * PLAYER.y });
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, cum };
}

/** Point at fraction k (0..1) of the route's length. */
export function along(route: Route, k: number): Pt {
  const total = route.cum[route.cum.length - 1];
  const d = Math.min(1, Math.max(0, k)) * total;
  let i = 1;
  while (i < route.cum.length - 1 && route.cum[i] < d) i++;
  const seg = route.cum[i] - route.cum[i - 1] || 1;
  const u = (d - route.cum[i - 1]) / seg;
  const p = route.pts[i - 1], q = route.pts[i];
  return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u };
}

export const ROUTES: readonly Route[] = BANKS.map((_, i) => routeFrom(i));
