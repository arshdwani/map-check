// Every tuning number in one place. The simulation runs at a fixed 60 steps per second in a 1920×1080 logical
// screen; the renderer scales that to whatever display the booth has.

export const HZ = 60;
export const DT = 1 / HZ;
export const RUN_SECONDS = 90;
export const OVERTIME_AT = 70; // last 20 s score double

export const W = 1920;
export const H = 1080;

/** The lane: where the drones fight (logical px). */
export const LANE = { x: 60, y: 170, w: 1300, h: 640 } as const;
/** Enemy drone slots inside the lane (they walk in from the right and stop here). */
export const SLOTS: readonly { x: number; y: number }[] = [
  { x: 740, y: 460 }, { x: 900, y: 380 }, { x: 900, y: 570 }, { x: 1060, y: 460 },
  { x: 1060, y: 650 }, { x: 740, y: 650 }, { x: 1220, y: 555 },
];
export const DRONE_R = 56; // click radius of a normal drone
export const BIG_R = 72;

/** The minimap panel (logical px), bottom-right, far from the lane on purpose. */
export const MAP = { x: 1452, y: 590, size: 430 } as const;
export const HUNTER_HIT_R = 0.085; // click radius on the minimap, as a fraction of the map size

export const LAST_HIT_DMG = 24; // a drone is "ripe" when its health is at or below this
export const DRONE_HP = 100;
export const BIG_HP = 240;
export const WALK_IN = 1.1; // s for a drone to walk from the edge to its slot

export const SCORE = {
  lastHit: 10,
  bigLastHit: 30,
  spotBase: 40,
  spotSpeed: 60, // extra for an instant spot, falling to 0 at arrival
  caught: -100,
  falseCall: -20,
} as const;

export const COMBO_STEP = 3; // every 3 last hits in a row adds ×0.25
export const COMBO_MAX_MULT = 3;

export const WHIFF_LOCK = 0.35; // s the lane ignores clicks after clicking a drone too early
export const EARLY_GRACE = 0.1; // s: a click this close before the glow still counts (human reaction is fuzzy)
export const FALSE_CALL_LOCK = 0.5; // s the map ignores calls after a false call
export const CAUGHT_SECONDS = 1.6; // white-out when a hunter reaches you

/** Difficulty over the run, interpolated by time. */
export function ripeWindow(t: number): number {
  return lerp(1.35, 0.8, clamp01(t / RUN_SECONDS)); // how long a ripe drone waits before your allies finish it
}

export function huntTravel(t: number): number {
  if (t < 20) return 6.5; // the first hunter is slow
  return lerp(5.2, 3.6, clamp01((t - 20) / (RUN_SECONDS - 20)));
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
