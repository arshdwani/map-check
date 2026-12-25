// Every tuning number in one place. The simulation runs at a fixed 60 steps per second in a 1920×1080 logical
// screen; the renderer scales that to whatever display the booth has.

export const HZ = 60;
export const DT = 1 / HZ;
export const RUN_SECONDS = 90;
export const OVERTIME_AT = 60; // the last 30 s: the storm rolls in, points double, hunters come faster

export const W = 1920;
export const H = 1080;

/** The lane: the sky bridge where the drones fight (logical px). */
export const LANE = { x: 40, y: 290, w: 1370, h: 640 } as const;
/** The storm gate enemy drones fly out of, at the far right of the bridge. */
export const GATE = { x: 1420, y: 400 } as const;
/** Enemy drone slots on the bridge, in three rows: far, middle and near. */
export const SLOTS: readonly { x: number; y: number }[] = [
  { x: 640, y: 395 }, { x: 860, y: 385 }, { x: 1080, y: 395 }, { x: 1290, y: 400 },
  { x: 745, y: 575 }, { x: 980, y: 570 }, { x: 1210, y: 580 },
  { x: 600, y: 770 }, { x: 830, y: 780 }, { x: 1060, y: 775 }, { x: 1290, y: 770 },
];
export const DRONE_R = 82; // click radius of a normal drone in the middle row
export const BIG_R = 100;
/** Nearer drones are bigger: scale by height on the bridge. */
export const depthAt = (y: number): number => 0.88 + 0.24 * clamp01((y - 390) / 385);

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
  falseCall: -50,
} as const;

export const COMBO_STEP = 3; // every 3 last hits in a row adds ×0.25
export const COMBO_MAX_MULT = 3;

export const WHIFF_LOCK = 0.35; // s the lane ignores clicks after clicking a drone too early
export const EARLY_GRACE = 0.1; // s: a click this close before the glow still counts (human reaction is fuzzy)
export const FALSE_CALL_LOCK = 0.5; // s the map ignores calls after a false call
export const FALSE_CALL_EYES = 2; // points of awareness (0..100) each false call costs: guessing isn't looking
export const NEAR_MISS = 1.8; // a click within this many hit radii of a hunter is a near miss, not a false call
// Mashing jams the map: this many false calls within the window and no call counts until you stop for JAM_SECONDS.
export const JAM_CALLS = 3;
export const JAM_WINDOW = 5;
export const JAM_SECONDS = 1.5;
export const CAUGHT_SECONDS = 1.6; // white-out when a hunter reaches you

/** About what the pro bot scores, for the empty board's "can you beat it?" (a test keeps it honest). */
export const PRO_PAR = 4400;

/** Difficulty over the run, interpolated by time. */
export function ripeWindow(t: number): number {
  return lerp(1.35, 0.85, clamp01(t / RUN_SECONDS)); // how long a ripe drone waits before your allies finish it
}

export function huntTravel(t: number): number {
  if (t < 19) return 6.5; // the first hunter is slow
  if (t < OVERTIME_AT) return lerp(5.4, 3.8, (t - 19) / (OVERTIME_AT - 19));
  return lerp(2.1, 1.7, clamp01((t - OVERTIME_AT) / 25));
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
