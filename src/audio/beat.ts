// The storm's heartbeat: the last thirty seconds get a beat that speeds up. Kept apart from the synth so the timing
// can be tested without a sound card.

import { OVERTIME_AT, RUN_SECONDS } from '../core/config.ts';

/** Beats per second in each third of the storm. */
const TEMPO = [2, 2.5, 3] as const;
const PART = (RUN_SECONDS - OVERTIME_AT) / TEMPO.length;

/** How many beats have played by run time t. A new whole number means: play one now. */
export function beatsBy(t: number): number {
  const s = Math.min(t, RUN_SECONDS) - OVERTIME_AT;
  if (s < 0) return 0;
  let n = 1; // the first one lands with the storm
  TEMPO.forEach((bps, i) => { n += Math.max(0, Math.min(PART, s - i * PART)) * bps; });
  return Math.floor(n + 1e-6);
}
