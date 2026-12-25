// The game itself, with no DOM: a fixed-step simulation of one 90-second run. The browser feeds it clicks and key
// presses; tests and the attract-mode bot feed it the same calls. Same seed + same inputs = same run, always.

import {
  BIG_R, CAUGHT_SECONDS, EARLY_GRACE, COMBO_MAX_MULT, COMBO_STEP, DRONE_R, DT, FALSE_CALL_LOCK, GATE, HUNTER_HIT_R, HZ,
  JAM_CALLS, JAM_SECONDS, JAM_WINDOW, LANE, MAP, NEAR_MISS, OVERTIME_AT, RUN_SECONDS, SCORE, SLOTS, W, WHIFF_LOCK, depthAt,
} from './config.ts';
import { buildSchedule, type DronePlan, type HunterPlan, type Schedule } from './schedule.ts';
import { ROUTES, along, type Pt } from './skymap.ts';

export type DroneState = 'waiting' | 'walking' | 'fighting' | 'ripe' | 'taken' | 'missed';
export type HunterState = 'waiting' | 'active' | 'spotted' | 'caught';

export interface Drone extends DronePlan {
  state: DroneState;
  hp: number;
  hitIdx: number;
  endT: number; // when it was taken or finished by allies
  /** Clicked too early: it will never glow, and allies finish it (spam-clicking loses drones). */
  spoiled: boolean;
}

export interface Hunter extends HunterPlan {
  state: HunterState;
  endT: number;
  /** Seconds from appearing to being spotted (only when spotted). */
  delay: number;
}

export type GameEvent =
  | { type: 'wave'; t: number }
  | { type: 'ripe'; t: number; drone: number }
  | { type: 'lastHit'; t: number; drone: number; x: number; y: number; gain: number; combo: number; big: boolean }
  | { type: 'missed'; t: number; drone: number; x: number; y: number }
  | { type: 'whiff'; t: number; x: number; y: number }
  | { type: 'allyHit'; t: number; drone: number; dmg: number }
  | { type: 'hunter'; t: number; hunter: number }
  | { type: 'spot'; t: number; hunter: number; delay: number; gain: number; at: Pt }
  | { type: 'caught'; t: number; hunter: number }
  | { type: 'falseCall'; t: number; at: Pt | null; cost: number }
  | { type: 'nearMiss'; t: number; at: Pt }
  | { type: 'jam'; t: number }
  | { type: 'overtime'; t: number }
  | { type: 'end'; t: number };

export interface Run {
  seed: number;
  tick: number;
  t: number;
  over: boolean;
  score: number;
  combo: number;
  bestCombo: number;
  lastHits: number;
  missed: number;
  whiffs: number;
  falseCalls: number;
  laneLockUntil: number;
  mapLockUntil: number;
  /** Too many false calls in a row: until then no call counts, and every further try pushes it back. */
  jamUntil: number;
  recentFalse: number[];
  /** Calls made on a jammed map (mashing). */
  mashed: number;
  caughtUntil: number;
  overtime: boolean;
  drones: Drone[];
  hunters: Hunter[];
  /** Events since the last drain (renderer, audio and the booth board consume them). */
  events: GameEvent[];
  /** Number of inputs taken (for the idle watchdog and tests). */
  inputs: number;
  /** The script this run plays (a duel's differs from the one its seed alone would build). */
  plan: Schedule;
  /** The score at each whole second (index = second), so the next player can race it in a duel. */
  track: number[];
}

export function newRun(seed: number, schedule: Schedule = buildSchedule(seed)): Run {
  return {
    seed, tick: 0, t: 0, over: false, score: 0, combo: 0, bestCombo: 0, lastHits: 0, missed: 0, whiffs: 0,
    falseCalls: 0, laneLockUntil: 0, mapLockUntil: 0, jamUntil: 0, recentFalse: [], mashed: 0, caughtUntil: 0, overtime: false,
    drones: schedule.drones.map((d) => ({ ...d, state: 'waiting', hp: d.maxHp, hitIdx: 0, endT: 0, spoiled: false })),
    hunters: schedule.hunters.map((h) => ({ ...h, state: 'waiting', endT: 0, delay: 0 })),
    events: [], inputs: 0, plan: schedule, track: [0],
  };
}

export const multiplier = (combo: number): number => Math.min(COMBO_MAX_MULT, 1 + 0.25 * Math.floor(combo / COMBO_STEP));

/** Advance one fixed step (1/60 s). */
export function step(run: Run): void {
  if (run.over) return;
  run.tick++;
  run.t = run.tick / HZ;
  const t = run.t;
  if (!run.overtime && t >= OVERTIME_AT) {
    run.overtime = true;
    run.events.push({ type: 'overtime', t });
  }

  for (const d of run.drones) {
    switch (d.state) {
      case 'waiting':
        if (t >= d.spawnT) {
          d.state = 'walking';
          if (d.id === 0 || run.drones[d.id - 1]?.wave !== d.wave) run.events.push({ type: 'wave', t });
        }
        break;
      case 'walking':
        if (t >= d.arriveT) d.state = 'fighting';
        break;
      case 'fighting':
        while (d.hitIdx < d.hits.length && d.hits[d.hitIdx].t <= t) {
          const h = d.hits[d.hitIdx++];
          d.hp = Math.max(0, d.hp - h.dmg);
          run.events.push({ type: 'allyHit', t, drone: d.id, dmg: h.dmg });
        }
        if (t >= d.ripeT) {
          d.state = 'ripe';
          if (!d.spoiled) run.events.push({ type: 'ripe', t, drone: d.id });
        }
        break;
      case 'ripe':
        if (t >= d.dieT) {
          d.state = 'missed';
          d.endT = t;
          d.hp = 0;
          run.missed++;
          const p = dronePos(d, t);
          run.events.push({ type: 'missed', t, drone: d.id, x: p.x, y: p.y });
        }
        break;
      default:
        break;
    }
  }

  for (const h of run.hunters) {
    if (h.state === 'waiting' && t >= h.spawnT) {
      h.state = 'active';
      run.events.push({ type: 'hunter', t, hunter: h.id });
    } else if (h.state === 'active' && t >= h.spawnT + h.travel) {
      h.state = 'caught';
      h.endT = t;
      run.score = Math.max(0, run.score + SCORE.caught);
      run.combo = 0;
      run.caughtUntil = t + CAUGHT_SECONDS;
      run.events.push({ type: 'caught', t, hunter: h.id });
    }
  }

  if (run.tick % HZ === 0) run.track.push(run.score);
  if (t >= RUN_SECONDS) {
    run.over = true;
    run.events.push({ type: 'end', t });
  }
}

/** Run the simulation up to time `t` (s). */
export function advanceTo(run: Run, t: number): void {
  while (!run.over && run.t + DT / 2 < t) step(run);
}

/** Where a drone is drawn at time t (logical px): flying in from the storm gate, then at its slot. */
export function dronePos(d: DronePlan, t: number): Pt {
  const slot = SLOTS[d.slot];
  const k = Math.min(1, Math.max(0, (t - d.spawnT) / (d.arriveT - d.spawnT)));
  const e = 1 - (1 - k) * (1 - k);
  return { x: GATE.x + (slot.x - GATE.x) * e, y: GATE.y + (slot.y - GATE.y) * e + Math.sin(d.id * 1.7 + t * 2.1) * 6 };
}

/** Where a hunter is on the minimap at time t, normalised 0..1. */
export function hunterPos(h: HunterPlan, t: number): Pt {
  return along(ROUTES[h.bank], (t - h.spawnT) / h.travel);
}

export function mapToScreen(p: Pt): Pt {
  return { x: MAP.x + p.x * MAP.size, y: MAP.y + p.y * MAP.size };
}

export function inMap(x: number, y: number): boolean {
  return x >= MAP.x && x <= MAP.x + MAP.size && y >= MAP.y && y <= MAP.y + MAP.size;
}

export function inLane(x: number, y: number): boolean {
  return x >= LANE.x && x <= Math.min(W, LANE.x + LANE.w + 120) && y >= LANE.y && y <= LANE.y + LANE.h;
}

/** A click or tap at logical (x, y). */
export function pointer(run: Run, x: number, y: number): void {
  if (run.over) return;
  run.inputs++;
  if (inMap(x, y)) {
    callAt(run, { x: (x - MAP.x) / MAP.size, y: (y - MAP.y) / MAP.size });
    return;
  }
  if (!inLane(x, y)) return;
  const t = run.t;
  if (t < run.laneLockUntil || t < run.caughtUntil) return;
  // The nearest clickable drone under the pointer.
  let best: Drone | null = null;
  let bestD = Infinity;
  for (const d of run.drones) {
    if (d.state !== 'walking' && d.state !== 'fighting' && d.state !== 'ripe') continue;
    const p = dronePos(d, t);
    const dist = Math.hypot(p.x - x, p.y - y);
    if (dist <= (d.big ? BIG_R : DRONE_R) * depthAt(p.y) && dist < bestD) {
      best = d;
      bestD = dist;
    }
  }
  if (!best) return; // empty sky: no penalty
  const onTime = !best.spoiled && (best.state === 'ripe' || (best.state === 'fighting' && best.ripeT - t <= EARLY_GRACE));
  if (onTime) {
    best.state = 'taken';
    best.endT = t;
    best.hp = 0;
    run.combo++;
    run.bestCombo = Math.max(run.bestCombo, run.combo);
    run.lastHits++;
    const gain = Math.round((best.big ? SCORE.bigLastHit : SCORE.lastHit) * multiplier(run.combo) * (run.overtime ? 2 : 1));
    run.score += gain;
    const p = dronePos(best, t);
    run.events.push({ type: 'lastHit', t, drone: best.id, x: p.x, y: p.y, gain, combo: run.combo, big: best.big });
  } else {
    run.whiffs++;
    run.combo = 0;
    run.laneLockUntil = t + WHIFF_LOCK;
    best.spoiled = true;
    run.events.push({ type: 'whiff', t, x, y });
  }
}

/** Space bar (or a key on a booth button box): call the most urgent hunter on the map. */
export function callKey(run: Run): void {
  if (run.over) return;
  run.inputs++;
  if (jammed(run)) return;
  const active = run.hunters.filter((h) => h.state === 'active');
  if (active.length === 0) {
    falseCall(run, null);
    return;
  }
  if (run.t < run.mapLockUntil) return;
  const urgent = active.reduce((a, b) => (a.spawnT + a.travel <= b.spawnT + b.travel ? a : b));
  spot(run, urgent);
}

/** A click on the minimap at normalised point p. */
function callAt(run: Run, p: Pt): void {
  const t = run.t;
  if (jammed(run) || t < run.mapLockUntil) return;
  let best: Hunter | null = null;
  let bestD = Infinity;
  for (const h of run.hunters) {
    if (h.state !== 'active') continue;
    const q = hunterPos(h, t);
    const dist = Math.hypot(q.x - p.x, q.y - p.y);
    if (dist < bestD) {
      best = h;
      bestD = dist;
    }
  }
  if (best && bestD <= HUNTER_HIT_R) spot(run, best);
  else if (best && bestD <= HUNTER_HIT_R * NEAR_MISS) run.events.push({ type: 'nearMiss', t, at: p });
  else falseCall(run, p);
}

/** Is the map jammed? A call made while it is keeps it jammed, so mashing never sees anything. */
function jammed(run: Run): boolean {
  if (run.t >= run.jamUntil) return false;
  run.jamUntil = run.t + JAM_SECONDS;
  run.mashed++;
  return true;
}

function spot(run: Run, h: Hunter): void {
  const t = run.t;
  h.state = 'spotted';
  h.endT = t;
  h.delay = t - h.spawnT;
  const speed = Math.max(0, 1 - h.delay / h.travel);
  const gain = Math.round((SCORE.spotBase + SCORE.spotSpeed * speed) * (run.overtime ? 2 : 1));
  run.score += gain;
  run.events.push({ type: 'spot', t, hunter: h.id, delay: h.delay, gain, at: hunterPos(h, t) });
}

function falseCall(run: Run, at: Pt | null): void {
  const t = run.t;
  if (t < run.mapLockUntil) return;
  run.falseCalls++;
  const cost = Math.min(run.score, -SCORE.falseCall);
  run.score -= cost;
  run.mapLockUntil = t + FALSE_CALL_LOCK;
  run.events.push({ type: 'falseCall', t, at, cost });
  run.recentFalse = [...run.recentFalse.filter((f) => t - f < JAM_WINDOW), t];
  if (run.recentFalse.length >= JAM_CALLS) {
    run.recentFalse = [];
    run.jamUntil = t + JAM_SECONDS;
    run.events.push({ type: 'jam', t });
  }
}

export function drain(run: Run): GameEvent[] {
  const e = run.events;
  run.events = [];
  return e;
}
