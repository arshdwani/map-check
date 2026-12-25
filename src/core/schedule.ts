// A run's script, built up front from its seed: every wave of drones (with the exact moment each one turns ripe)
// and every hunter (when, from where, how fast). The structure is the same for every player (same number of
// drones and hunters at about the same times), only the details move, so booth scores are comparable.

import {
  BIG_HP, DRONE_HP, LAST_HIT_DMG, SLOTS, WALK_IN, huntTravel, ripeWindow,
} from './config.ts';
import { createRng, type Rng } from './rng.ts';
import { BANKS } from './skymap.ts';

export interface DronePlan {
  id: number;
  wave: number;
  slot: number;
  big: boolean;
  maxHp: number;
  spawnT: number; // starts walking in
  arriveT: number; // reaches its slot and starts trading hits
  hits: { t: number; dmg: number }[]; // ally hits until it is ripe
  ripeT: number; // health at or below LAST_HIT_DMG from here
  dieT: number; // allies finish it here if nobody takes the last hit
}

export interface HunterPlan {
  id: number;
  spawnT: number;
  travel: number; // s from appearing to reaching the player
  bank: number; // which cloud bank it leaves
}

export interface Schedule {
  seed: number;
  drones: DronePlan[];
  hunters: HunterPlan[];
}

/** Wave start times and sizes. */
export const WAVES: readonly { t: number; size: number; big: boolean }[] = [
  { t: 0.2, size: 4, big: false },
  { t: 8, size: 5, big: false },
  { t: 15.5, size: 5, big: false },
  { t: 22.5, size: 5, big: true },
  { t: 29.5, size: 6, big: false },
  { t: 37, size: 6, big: true },
  { t: 44.5, size: 6, big: false },
  { t: 52, size: 6, big: true },
  { t: 59, size: 6, big: false },
  { t: 65, size: 7, big: true },
  { t: 71, size: 7, big: false },
  { t: 77, size: 7, big: true },
  { t: 83, size: 5, big: false },
];
const LAST_RIPE = 88.4; // the last drone's glow, so every drone is settled before the clock stops

/** Hunter spawn times; `double` sends a second hunter from another bank at the same moment. Ten of the 17 come in the last 30 s. */
export const HUNTS: readonly { t: number; double?: boolean }[] = [
  { t: 13 }, { t: 20 }, { t: 27 }, { t: 34 }, { t: 41 }, { t: 48 }, { t: 54.5 },
  { t: 61 }, { t: 64.8, double: true }, { t: 69 }, { t: 72.8, double: true }, { t: 77 }, { t: 80.8, double: true }, { t: 85 },
];

export function buildSchedule(seed: number): Schedule {
  const rng = createRng(seed);
  const drones: DronePlan[] = [];
  let id = 0;
  WAVES.forEach((w, wi) => {
    // Free slots only: the last drones of the wave before are still there when this one flies in.
    const busy = new Set(drones.filter((d) => d.dieT > w.t + WALK_IN * 0.5).map((d) => d.slot));
    const slots = shuffle(rng, SLOTS.map((_, i) => i).filter((i) => !busy.has(i))).slice(0, w.size);
    const bigAt = w.big ? rng.int(1, w.size - 1) : -1; // never the first to go
    // Ripe moments: spread from a little after arrival until just after the next wave starts flying in, so the lane
    // is never empty. That is one glow every 1.5 s or so early on and one every 0.8 s at the end.
    const next = WAVES[wi + 1];
    const from = w.t + WALK_IN + rng.range(1.2, 1.6);
    const to = next ? next.t + rng.range(0.6, 0.95) : LAST_RIPE;
    const gap = (to - from) / (w.size - 1);
    for (let k = 0; k < w.size; k++) {
      const big = k === bigAt;
      const maxHp = big ? BIG_HP : DRONE_HP;
      const spawnT = w.t + k * 0.09;
      const arriveT = spawnT + WALK_IN;
      const wobble = k === 0 || k === w.size - 1 ? 0 : rng.range(-0.22, 0.22) * gap;
      const ripeT = Math.max(from + k * gap + wobble, arriveT + 0.9);
      drones.push({
        id: id++, wave: wi, slot: slots[k], big, maxHp, spawnT, arriveT,
        hits: hitsBetween(rng, arriveT, ripeT, maxHp), ripeT, dieT: ripeT + ripeWindow(ripeT) * (big ? 1.15 : 1),
      });
    }
  });

  const hunters: HunterPlan[] = [];
  let lastBank = -1;
  const nextBank = (avoid: number): number => {
    let b = rng.int(0, BANKS.length - 1);
    while (b === lastBank || b === avoid) b = rng.int(0, BANKS.length - 1);
    return b;
  };
  for (const h of HUNTS) {
    const jitter = h.t < 15 ? 0 : rng.range(-0.6, 0.6);
    const spawnT = h.t + jitter;
    const travel = huntTravel(spawnT);
    const bank = nextBank(-1);
    hunters.push({ id: hunters.length, spawnT, travel, bank });
    if (h.double) {
      const second = nextBank(bank);
      hunters.push({ id: hunters.length, spawnT: spawnT + rng.range(0.1, 0.5), travel: travel * 1.1, bank: second });
      lastBank = second;
    } else {
      lastBank = bank;
    }
  }
  return { seed, drones, hunters };
}

/** Ally hits that take a drone from full health to just under the last-hit line, landing the final one at ripeT. */
function hitsBetween(rng: Rng, from: number, ripeT: number, maxHp: number): { t: number; dmg: number }[] {
  const n = Math.max(3, Math.round((ripeT - from) / 0.42));
  const target = maxHp - (LAST_HIT_DMG - rng.range(1, 7)); // total damage dealt by allies before ripe
  const weights = Array.from({ length: n }, () => rng.range(0.7, 1.3));
  const sum = weights.reduce((a, b) => a + b, 0);
  const hits: { t: number; dmg: number }[] = [];
  let dealt = 0;
  for (let i = 0; i < n; i++) {
    const t = i === n - 1 ? ripeT : from + ((i + 1) / n) * (ripeT - from) + rng.range(-0.06, 0.06);
    const dmg = i === n - 1 ? target - dealt : (weights[i] / sum) * target;
    dealt += dmg;
    hits.push({ t: Math.min(t, ripeT), dmg });
  }
  return hits;
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
