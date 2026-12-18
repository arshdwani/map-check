// A run's script, built up front from its seed: every wave of drones (with the exact moment each one turns ripe)
// and every hunter (when, from where, how fast). The structure is the same for every player (same number of
// drones and hunters at about the same times), only the details move, so booth scores are comparable.

import {
  BIG_HP, DRONE_HP, LAST_HIT_DMG, RUN_SECONDS, SLOTS, WALK_IN, huntTravel, ripeWindow,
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
  { t: 0.4, size: 4, big: false },
  { t: 9.4, size: 4, big: false },
  { t: 18.4, size: 4, big: false },
  { t: 27.4, size: 5, big: true },
  { t: 35.4, size: 5, big: false },
  { t: 43.4, size: 5, big: true },
  { t: 51.4, size: 5, big: false },
  { t: 59.4, size: 6, big: true },
  { t: 66.4, size: 6, big: false },
  { t: 73.4, size: 6, big: true },
  { t: 80.4, size: 6, big: false },
];

/** Hunter spawn times; `double` sends a second hunter from another bank at the same moment. */
export const HUNTS: readonly { t: number; double?: boolean }[] = [
  { t: 13 }, { t: 19.5 }, { t: 25.5 }, { t: 31 }, { t: 36.5 }, { t: 41.5 }, { t: 47 }, { t: 52.5 },
  { t: 57.5 }, { t: 62.5 }, { t: 66.5 }, { t: 70.5, double: true }, { t: 75 }, { t: 79 }, { t: 82.5, double: true },
];

export function buildSchedule(seed: number): Schedule {
  const rng = createRng(seed);
  const drones: DronePlan[] = [];
  let id = 0;
  WAVES.forEach((w, wi) => {
    const slots = shuffle(rng, SLOTS.map((_, i) => i)).slice(0, w.size);
    const bigAt = w.big ? rng.int(1, w.size - 1) : -1; // never the first to go
    // Ripe moments: the first a little after arrival, then one every 0.5–1.2 s (tighter late in the run).
    const tight = w.t / RUN_SECONDS;
    let ripe = w.t + WALK_IN + rng.range(1.3, 1.8);
    for (let k = 0; k < w.size; k++) {
      const big = k === bigAt;
      const maxHp = big ? BIG_HP : DRONE_HP;
      const spawnT = w.t + k * 0.09;
      const arriveT = spawnT + WALK_IN;
      const ripeT = Math.max(ripe, arriveT + 0.9);
      drones.push({
        id: id++, wave: wi, slot: slots[k], big, maxHp, spawnT, arriveT,
        hits: hitsBetween(rng, arriveT, ripeT, maxHp), ripeT, dieT: ripeT + ripeWindow(ripeT) * (big ? 1.15 : 1),
      });
      ripe = ripeT + rng.range(0.6 - 0.15 * tight, 1.25 - 0.3 * tight);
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
