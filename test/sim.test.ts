import { describe, expect, it } from 'vitest';
import {
  CAUGHT_SECONDS, FALSE_CALL_LOCK, HUNTER_HIT_R, HZ, JAM_CALLS, JAM_SECONDS, LAST_HIT_DMG, MAP, OVERTIME_AT, RUN_SECONDS, SCORE, WHIFF_LOCK,
} from '../src/core/config.ts';
import {
  advanceTo, callKey, dronePos, drain, hunterPos, mapToScreen, multiplier, newRun, pointer, step, type Run,
} from '../src/core/sim.ts';
import { buildSchedule, HUNTS, WAVES } from '../src/core/schedule.ts';

const SEED = 12345;

function clickDrone(run: Run, id: number): void {
  const p = dronePos(run.drones[id], run.t);
  pointer(run, p.x, p.y);
}

function clickHunter(run: Run, id: number): void {
  const p = mapToScreen(hunterPos(run.hunters[id], run.t));
  pointer(run, p.x, p.y);
}

/** First drone (by ripe time) that turns ripe at or after t. */
function nextRipe(run: Run, after = 0) {
  return [...run.drones].filter((d) => d.ripeT >= after).sort((a, b) => a.ripeT - b.ripeT)[0];
}

describe('schedule', () => {
  it('is the same for the same seed and different for another', () => {
    expect(buildSchedule(7)).toEqual(buildSchedule(7));
    expect(buildSchedule(7)).not.toEqual(buildSchedule(8));
  });

  it('gives every player the same amount of work (drones and hunters) whatever the seed', () => {
    const drones = WAVES.reduce((a, w) => a + w.size, 0);
    const hunters = HUNTS.reduce((a, h) => a + (h.double ? 2 : 1), 0);
    for (let s = 1; s <= 50; s++) {
      const sc = buildSchedule(s * 104729);
      expect(sc.drones).toHaveLength(drones);
      expect(sc.drones.filter((d) => d.big)).toHaveLength(WAVES.filter((w) => w.big).length);
      expect(sc.hunters).toHaveLength(hunters);
    }
  });

  it('turns each drone ripe after it arrives, with health above zero and at or under the last-hit line', () => {
    for (let s = 1; s <= 30; s++) {
      for (const d of buildSchedule(s).drones) {
        expect(d.ripeT).toBeGreaterThan(d.arriveT);
        expect(d.dieT).toBeGreaterThan(d.ripeT + 0.7);
        const dealt = d.hits.reduce((a, h) => a + h.dmg, 0);
        const hp = d.maxHp - dealt;
        expect(hp).toBeGreaterThan(0);
        expect(hp).toBeLessThanOrEqual(LAST_HIT_DMG + 1e-9);
        expect(d.hits[d.hits.length - 1].t).toBeCloseTo(d.ripeT, 9);
        for (const h of d.hits) expect(h.dmg).toBeGreaterThan(0);
      }
    }
  });

  it('resolves every drone and every hunter before the run ends', () => {
    for (let s = 1; s <= 50; s++) {
      const sc = buildSchedule(s * 31);
      for (const d of sc.drones) expect(d.dieT).toBeLessThan(RUN_SECONDS);
      for (const h of sc.hunters) expect(h.spawnT + h.travel).toBeLessThan(RUN_SECONDS);
    }
  });

  it('never leaves the lane empty: once the first wave is in, there is always a drone on its way or fighting', () => {
    for (let s = 1; s <= 60; s++) {
      const { drones } = buildSchedule(s * 7919);
      const last = Math.max(...drones.map((d) => d.ripeT));
      // The fastest possible player takes every drone the moment it glows.
      for (let t = drones[0].arriveT; t < last; t += 1 / 30) {
        expect(drones.some((d) => d.spawnT <= t && d.ripeT > t), `empty at ${t.toFixed(2)} s, seed ${s}`).toBe(true);
      }
      expect(RUN_SECONDS - last).toBeLessThan(2);
    }
  });

  it('never puts two living drones in the same slot', () => {
    for (let s = 1; s <= 60; s++) {
      const { drones } = buildSchedule(s * 7919);
      drones.forEach((a, i) => drones.slice(i + 1).forEach((b) => {
        if (a.slot === b.slot) expect(b.arriveT).toBeGreaterThan(a.dieT);
      }));
    }
  });

  it('heats up: the last 30 s bring more hunters, faster, and more drones', () => {
    const { drones, hunters } = buildSchedule(SEED);
    const late = hunters.filter((h) => h.spawnT >= OVERTIME_AT - 1), early = hunters.filter((h) => h.spawnT < OVERTIME_AT - 1);
    expect(late.length).toBeGreaterThan(early.length); // in half the time
    expect(Math.max(...late.map((h) => h.travel))).toBeLessThan(Math.min(...early.map((h) => h.travel)));
    const rate = (from: number, to: number) => drones.filter((d) => d.ripeT >= from && d.ripeT < to).length / (to - from);
    expect(rate(60, 90)).toBeGreaterThan(rate(0, 60) * 1.3);
  });

  it('never sends two hunters in a row from the same cloud bank', () => {
    for (let s = 1; s <= 50; s++) {
      const hs = buildSchedule(s).hunters;
      for (let i = 1; i < hs.length; i++) expect(hs[i].bank).not.toBe(hs[i - 1].bank);
    }
  });

  it('keeps the first 13 seconds free of hunters, so a new player learns the lane first', () => {
    for (let s = 1; s <= 20; s++) expect(Math.min(...buildSchedule(s).hunters.map((h) => h.spawnT))).toBe(13);
  });
});

describe('last hits', () => {
  it('scores a ripe drone, builds the combo and records the event', () => {
    const run = newRun(SEED);
    const d = nextRipe(run);
    advanceTo(run, d.ripeT + 0.1);
    drain(run);
    clickDrone(run, d.id);
    expect(run.drones[d.id].state).toBe('taken');
    expect(run.lastHits).toBe(1);
    expect(run.combo).toBe(1);
    expect(run.score).toBe(d.big ? SCORE.bigLastHit : SCORE.lastHit);
    expect(drain(run).some((e) => e.type === 'lastHit' && e.drone === d.id)).toBe(true);
  });

  it('punishes clicking too early: a whiff spoils that drone, resets the combo and locks the lane', () => {
    const run = newRun(SEED);
    const [a, b, c] = [...run.drones].sort((x, y) => x.ripeT - y.ripeT);
    advanceTo(run, a.ripeT + 0.05);
    clickDrone(run, a.id);
    expect(run.combo).toBe(1);
    // b is still well short of its glow: clicking it is a whiff.
    expect(b.ripeT - run.t).toBeGreaterThan(0.1);
    clickDrone(run, b.id);
    expect(run.whiffs).toBe(1);
    expect(run.combo).toBe(0);
    expect(run.drones[b.id].spoiled).toBe(true);
    expect(run.laneLockUntil).toBeCloseTo(run.t + WHIFF_LOCK, 5);
    // A spoiled drone never glows and can't be taken: allies finish it.
    advanceTo(run, b.ripeT + 0.4);
    expect(drain(run).some((e) => e.type === 'ripe' && e.drone === b.id)).toBe(false);
    clickDrone(run, b.id);
    expect(run.drones[b.id].state).toBe('ripe');
    advanceTo(run, b.dieT + 0.05);
    expect(run.drones[b.id].state).toBe('missed');
    // Other drones are unaffected.
    if (c.state === 'ripe' || c.ripeT > run.t) {
      advanceTo(run, Math.max(run.t, c.ripeT + 0.05, run.laneLockUntil + 0.01));
      if (run.drones[c.id].state === 'ripe') {
        clickDrone(run, c.id);
        expect(run.drones[c.id].state).toBe('taken');
      }
    }
  });

  it('forgives a click a hair before the glow (human reaction is fuzzy)', () => {
    const run = newRun(SEED);
    const a = nextRipe(run);
    advanceTo(run, a.ripeT - 0.06);
    expect(run.drones[a.id].state).toBe('fighting');
    clickDrone(run, a.id);
    expect(run.drones[a.id].state).toBe('taken');
    expect(run.whiffs).toBe(0);
  });

  it('lets allies finish a ripe drone nobody clicks: a miss, without breaking the combo', () => {
    const run = newRun(SEED);
    const [a, b] = [...run.drones].sort((x, y) => x.ripeT - y.ripeT);
    advanceTo(run, a.ripeT + 0.05);
    clickDrone(run, a.id);
    advanceTo(run, b.dieT + 0.05);
    expect(run.drones[b.id].state).toBe('missed');
    expect(run.missed).toBe(1);
    expect(run.combo).toBe(1);
  });

  it('ignores clicks on empty sky (no penalty for moving the mouse)', () => {
    const run = newRun(SEED);
    advanceTo(run, 5);
    const before = { ...run, events: [] };
    pointer(run, 120, 200);
    expect(run.whiffs).toBe(before.whiffs);
    expect(run.score).toBe(before.score);
  });

  it('grows the multiplier every 3 in a row, up to ×3', () => {
    expect([0, 2, 3, 5, 6, 9, 24, 99].map(multiplier)).toEqual([1, 1, 1.25, 1.25, 1.5, 1.75, 3, 3]);
  });
});

describe('hunters', () => {
  it('pays more for an early spot than a late one', () => {
    const early = newRun(SEED), late = newRun(SEED);
    const h = early.hunters[0];
    advanceTo(early, h.spawnT + 0.1);
    advanceTo(late, h.spawnT + h.travel - 0.2);
    clickHunter(early, 0);
    clickHunter(late, 0);
    expect(early.hunters[0].state).toBe('spotted');
    expect(late.hunters[0].state).toBe('spotted');
    expect(early.score).toBeGreaterThan(late.score);
    expect(early.score).toBeLessThanOrEqual(SCORE.spotBase + SCORE.spotSpeed);
    expect(late.score).toBeGreaterThanOrEqual(SCORE.spotBase);
  });

  it('catches you if nobody looks: penalty, combo reset and a white-out that blocks the lane', () => {
    const run = newRun(SEED);
    const h = run.hunters[0];
    const d = [...run.drones].filter((x) => x.ripeT < h.spawnT).sort((a, b) => a.ripeT - b.ripeT)[0];
    advanceTo(run, d.ripeT + 0.05);
    clickDrone(run, d.id);
    const scoreBefore = run.score;
    advanceTo(run, h.spawnT + h.travel + 0.05);
    expect(run.hunters[0].state).toBe('caught');
    expect(run.combo).toBe(0);
    expect(run.score).toBe(Math.max(0, scoreBefore + SCORE.caught));
    expect(run.caughtUntil).toBeCloseTo(h.spawnT + h.travel + CAUGHT_SECONDS, 1);
    // A ripe drone during the white-out can't be taken.
    const blocked = run.drones.find((x) => x.state === 'ripe');
    if (blocked) {
      clickDrone(run, blocked.id);
      expect(run.drones[blocked.id].state).toBe('ripe');
    }
  });

  it('SPACE spots the most urgent hunter; with none on the map it is a false call', () => {
    const run = newRun(SEED);
    advanceTo(run, 5);
    callKey(run);
    expect(run.falseCalls).toBe(1);
    expect(run.mapLockUntil).toBeCloseTo(run.t + FALSE_CALL_LOCK, 5);
    expect(run.score).toBe(0); // never below zero
    expect(drain(run).some((e) => e.type === 'falseCall' && e.cost === 0)).toBe(true); // and it says what it cost
    const double = run.hunters.findIndex((h, i) => i > 0 && Math.abs(h.spawnT - run.hunters[i - 1].spawnT) < 0.6);
    expect(double).toBeGreaterThan(0);
    const [a, b] = [run.hunters[double - 1], run.hunters[double]];
    advanceTo(run, b.spawnT + 0.2);
    callKey(run);
    const urgent = a.spawnT + a.travel <= b.spawnT + b.travel ? a : b;
    expect(run.hunters[urgent.id].state).toBe('spotted');
    callKey(run);
    expect(run.hunters[a.id].state).toBe('spotted');
    expect(run.hunters[b.id].state).toBe('spotted');
  });

  it('treats a click on empty map as a false call, and a click near a hunter as a spot', () => {
    const run = newRun(SEED);
    const h = run.hunters[0];
    advanceTo(run, h.spawnT + 0.5);
    const p = hunterPos(h, run.t);
    const far = { x: p.x > 0.5 ? 0.1 : 0.9, y: p.y > 0.5 ? 0.1 : 0.9 };
    pointer(run, MAP.x + far.x * MAP.size, MAP.y + far.y * MAP.size);
    expect(run.falseCalls).toBe(1);
    advanceTo(run, run.mapLockUntil + 0.02);
    clickHunter(run, 0);
    expect(run.hunters[0].state).toBe('spotted');
  });
});

describe('guessing at the map', () => {
  it('costs points for a false call, and says how many', () => {
    const run = newRun(SEED);
    run.score = 400;
    advanceTo(run, 5);
    drain(run);
    callKey(run);
    expect(run.score).toBe(400 + SCORE.falseCall);
    expect(drain(run)).toContainEqual(expect.objectContaining({ type: 'falseCall', cost: -SCORE.falseCall }));
  });

  it('is kind to a click that just misses a moving hunter: no cost, try again', () => {
    const run = newRun(SEED);
    const h = run.hunters[0];
    advanceTo(run, h.spawnT + 0.5);
    const p = mapToScreen(hunterPos(h, run.t));
    pointer(run, p.x, p.y - HUNTER_HIT_R * MAP.size * 1.4);
    expect(run.falseCalls).toBe(0);
    expect(run.hunters[0].state).toBe('active');
    expect(drain(run).some((e) => e.type === 'nearMiss')).toBe(true);
    clickHunter(run, 0);
    expect(run.hunters[0].state).toBe('spotted');
  });

  it('jams the map after three false calls in five seconds, for as long as you keep mashing', () => {
    const run = newRun(SEED);
    const h = run.hunters[0];
    advanceTo(run, h.spawnT - 2);
    for (let i = 0; i < JAM_CALLS; i++) {
      callKey(run);
      advanceTo(run, run.t + FALSE_CALL_LOCK + 0.02);
    }
    expect(run.falseCalls).toBe(JAM_CALLS);
    expect(run.jamUntil).toBeGreaterThan(run.t);
    // Mash until the hunter is halfway: it counts for nothing.
    while (run.t < h.spawnT + 2) {
      if (run.tick % 6 === 0) callKey(run);
      step(run);
    }
    expect(run.hunters[0].state).toBe('active');
    expect(run.falseCalls).toBe(JAM_CALLS);
    // Hands off for a moment, then one honest call works again.
    advanceTo(run, run.t + JAM_SECONDS + 0.05);
    callKey(run);
    expect(run.hunters[0].state).toBe('spotted');
  });

  it('does not jam for false calls spread over the run', () => {
    const run = newRun(SEED);
    for (const t of [1, 4, 7.5, 11]) {
      advanceTo(run, t);
      callKey(run);
    }
    expect(run.falseCalls).toBe(4);
    expect(run.jamUntil).toBe(0);
  });
});

describe('the run', () => {
  it('lasts exactly 90 seconds and says so once', () => {
    const run = newRun(SEED);
    let ends = 0;
    while (!run.over) {
      step(run);
      ends += drain(run).filter((e) => e.type === 'end').length;
    }
    expect(run.tick).toBe(RUN_SECONDS * HZ);
    expect(ends).toBe(1);
    step(run);
    expect(run.tick).toBe(RUN_SECONDS * HZ);
  });

  it('doubles points in overtime', () => {
    const run = newRun(SEED);
    const d = nextRipe(run, OVERTIME_AT + 0.5);
    // Watch the map all the way there, so no white-out blocks the click.
    while (run.t < d.ripeT + 0.05) {
      if (run.hunters.some((h) => h.state === 'active')) callKey(run);
      step(run);
    }
    expect(run.overtime).toBe(true);
    const before = run.score;
    clickDrone(run, d.id);
    expect(run.score - before).toBe((d.big ? SCORE.bigLastHit : SCORE.lastHit) * 2);
  });

  it('replays exactly: same seed and same inputs give the same run', () => {
    const play = () => {
      const run = newRun(99);
      const log: string[] = [];
      while (!run.over) {
        // A scripted player: takes every third ripe drone and calls hunters late with SPACE.
        for (const d of run.drones) if (d.state === 'ripe' && d.id % 3 === 0 && run.t - d.ripeT > 0.3) clickDrone(run, d.id);
        for (const h of run.hunters) if (h.state === 'active' && run.t - h.spawnT > h.travel * 0.6) callKey(run);
        step(run);
        log.push(...drain(run).map((e) => `${e.type}@${e.t.toFixed(3)}`));
      }
      return { score: run.score, log };
    };
    const a = play(), b = play();
    expect(a.log.length).toBeGreaterThan(100);
    expect(b).toEqual(a);
  });
});
