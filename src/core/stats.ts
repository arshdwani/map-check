// What a run says about the player: the score card, the skill numbers for the board, a timeline of the 90 seconds
// and a few coach-style lines. Pure functions of a finished run.

import { FALSE_CALL_EYES, RUN_SECONDS, SCORE } from './config.ts';
import type { Run } from './sim.ts';

export interface TimelineHunter {
  spawnT: number;
  endT: number;
  outcome: 'spotted' | 'caught';
}

export interface Result {
  seed: number;
  score: number;
  lastHits: number;
  ripeTotal: number;
  csPct: number; // 0..100
  hunters: number;
  spotted: number;
  caught: number;
  avgSpot: number; // s, over spotted hunters (0 if none)
  /** 0..100: how early, on average, you saw each hunter (a caught hunter counts 0), minus 2 for every false call. */
  awareness: number;
  falseCalls: number;
  /** Calls made while the map was jammed by too many false calls. */
  mashed: number;
  whiffs: number;
  bestCombo: number;
  /** CS% while a hunter was on the map vs while the map was clear (null if too few samples). */
  csWhileHunted: number | null;
  csWhileClear: number | null;
  title: string;
  lines: string[];
  timeline: { hunters: TimelineHunter[]; taken: number[]; missed: number[] };
}

const TITLES: readonly [number, string][] = [
  [84, 'Cloud9 Eyes'], [72, 'Shotcaller'], [60, 'Map Reader'], [46, 'Glancer'], [30, 'Lane Locked'], [0, 'Head Down'],
];

/** From this many false calls the card talks about guessing instead of praising the eyes. */
export const GUESSING = 4;

export function titleFor(awareness: number, csPct: number): string {
  // Eyes that saw nothing, or only guessed, get the bottom title however good the hands are.
  if (awareness < 5) return 'Head Down';
  const rating = 0.6 * awareness + 0.4 * csPct;
  return TITLES.find(([min]) => rating >= min)![1];
}

export const clock = (t: number): string => {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const pct = (a: number, b: number): number => (b ? Math.round((100 * a) / b) : 0);

export function summarize(run: Run): Result {
  const resolved = run.hunters.filter((h) => h.state === 'spotted' || h.state === 'caught');
  const spotted = resolved.filter((h) => h.state === 'spotted');
  const caught = resolved.filter((h) => h.state === 'caught');
  const ripe = run.drones.filter((d) => d.state === 'taken' || d.state === 'missed');
  const taken = ripe.filter((d) => d.state === 'taken');
  const avgSpot = spotted.length ? spotted.reduce((a, h) => a + h.delay, 0) / spotted.length : 0;
  const sight = resolved.length
    ? (100 * resolved.reduce((a, h) => a + (h.state === 'spotted' ? Math.max(0, 1 - h.delay / h.travel) : 0), 0)) / resolved.length
    : 0;
  const awareness = Math.max(0, Math.round(sight - FALSE_CALL_EYES * run.falseCalls));
  const csPct = pct(taken.length, ripe.length);

  // Split-attention cost: last-hit rate on drones that turned ripe while a hunter was flying vs on a clear map.
  const huntedAt = (t: number) => resolved.some((h) => h.spawnT <= t && t < h.endT);
  const hunted = ripe.filter((d) => huntedAt(d.ripeT));
  const clear = ripe.filter((d) => !huntedAt(d.ripeT));
  const csWhileHunted = hunted.length >= 4 ? pct(hunted.filter((d) => d.state === 'taken').length, hunted.length) : null;
  const csWhileClear = clear.length >= 4 ? pct(clear.filter((d) => d.state === 'taken').length, clear.length) : null;

  // lines[0] is always the eyes line: the booth swaps it for the pro-bot comparison.
  const lines: string[] = [
    !resolved.length
      ? 'No hunter finished its flight this run.'
      : spotted.length
        ? `You saw ${spotted.length} of ${resolved.length} hunters, ${avgSpot.toFixed(1)} s after they appeared on average.`
        : `You saw none of the ${resolved.length} hunters. Look bottom-right!`,
  ];
  if (run.mashed >= 10) {
    lines.push('You mashed the map until it jammed. Look first, then call once.');
  } else if (run.falseCalls >= GUESSING) {
    lines.push(`${run.falseCalls} calls with no hunter there, −${-SCORE.falseCall} points each. Look first, then call.`);
  }
  const firstCaught = caught[0];
  const slowest = [...spotted].sort((a, b) => b.delay - a.delay)[0];
  if (firstCaught && run.score === 0) {
    // A score of 0 with hunters caught: say why (the card shows only two of these lines), so a head-down first run
    // reads as the lesson, not a bug.
    lines.push(`${caught.length} hunters reached you unseen, −100 each: that is why the score is 0. Glance bottom-right.`);
  } else if (firstCaught) {
    lines.push(`At ${clock(firstCaught.endT)} a hunter got you: he crossed the whole map in ${firstCaught.travel.toFixed(1)} s, unseen.`);
  } else if (slowest && slowest.delay > 1.5) {
    lines.push(`Your eyes stayed down longest at ${clock(slowest.endT)}: a hunter was out for ${slowest.delay.toFixed(1)} s before you saw him.`);
  }
  if (!taken.length) {
    lines.push(ripe.length ? 'No last hits landed: click a drone the moment it glows gold.' : 'No drone turned gold this run.');
  } else if (!spotted.length && resolved.length) {
    // Praising split attention needs the player to have looked at the map at least once.
    lines.push(`${csPct}% of last hits, but your eyes never left the lane.`);
  } else if (csWhileHunted !== null && csWhileClear !== null) {
    lines.push(csWhileClear - csWhileHunted >= 10
      ? `Last hits: ${csWhileClear}% on a clear map, ${csWhileHunted}% while a hunter was out. That gap is the cost of looking.`
      : `Last hits held up while hunters were out (${csWhileHunted}% vs ${csWhileClear}%). ${2 * spotted.length >= run.hunters.length ? 'That is real split attention.' : 'Now give the map a look too.'}`);
  }

  if (run.whiffs >= 4) lines.push(`${run.whiffs} drones clicked too early: wait for the gold glow.`);

  return {
    seed: run.seed,
    score: run.score,
    lastHits: taken.length,
    ripeTotal: ripe.length,
    csPct,
    hunters: resolved.length,
    spotted: spotted.length,
    caught: caught.length,
    avgSpot: Math.round(avgSpot * 100) / 100,
    awareness,
    falseCalls: run.falseCalls,
    mashed: run.mashed,
    whiffs: run.whiffs,
    bestCombo: run.bestCombo,
    csWhileHunted,
    csWhileClear,
    title: titleFor(awareness, csPct),
    lines: lines.slice(0, 3),
    timeline: {
      hunters: resolved.map((h) => ({ spawnT: h.spawnT, endT: h.endT, outcome: h.state as 'spotted' | 'caught' })),
      taken: taken.map((d) => d.endT),
      missed: ripe.filter((d) => d.state === 'missed').map((d) => d.endT),
    },
  };
}

/**
 * One coach line comparing the player with the pro bot on the same seed: the same drones and the same hunters, so
 * the gap is only where and when each of them looked.
 */
export function versusPro(you: Result, pro: Result): string {
  // avgSpot is 0 when nobody was seen, so speed is only compared when both of you saw at least one hunter.
  if (!pro.hunters && !you.hunters) return 'No hunter finished its flight on this run, so there was nothing to compare with the pro bot.';
  if (you.falseCalls >= GUESSING && you.falseCalls > you.spotted / 2) {
    return `You called ${you.falseCalls} times with no hunter there. The pro bot looked first: ${pro.spotted}/${pro.hunters} seen, ${pro.falseCalls} wrong calls.`;
  }
  const proSaw = `${pro.spotted} of ${pro.hunters} hunters, ${pro.avgSpot.toFixed(1)} s after they appeared`;
  if (you.spotted < pro.spotted) return `On this exact run, the pro bot saw ${proSaw}. You saw ${you.spotted}.`;
  if (you.spotted > pro.spotted) return `You beat the pro bot on this exact run: ${you.spotted} hunters seen to its ${pro.spotted}.`;
  if (!you.spotted) return `Neither you nor the pro bot saw any of the ${you.hunters} hunters on this run.`;
  if (you.avgSpot > pro.avgSpot + 0.3) {
    return `On this exact run, the pro bot saw ${proSaw}: ${(you.avgSpot - pro.avgSpot).toFixed(1)} s sooner than you.`;
  }
  return `You matched the pro bot on this exact run: ${you.spotted}/${you.hunters} seen, ${you.avgSpot.toFixed(1)} s vs its ${pro.avgSpot.toFixed(1)} s.`;
}

export const RUN_LENGTH = RUN_SECONDS;
