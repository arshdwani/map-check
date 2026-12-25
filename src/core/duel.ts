// "Beat the player before you": the next run at the booth is a duel against the last player who put initials on the
// board. The challenger gets the rival's run with the same drones and the same hunter moments and travel times, so
// the two scores are directly comparable. Every hunter leaves a different cloud bank than it did for the rival,
// though, so someone who watched the last run learns nothing about where to look.

import { createRng } from './rng.ts';
import type { HunterPlan, Schedule } from './schedule.ts';
import { BANKS } from './skymap.ts';
import type { Run } from './sim.ts';
import { GUESSING } from './stats.ts';

export interface Rival {
  initials: string;
  /** The run they played (drones and hunters), the base of the duel. */
  plan: Schedule;
  /** Per hunter id: seconds from appearing to being seen, or null if he got them. */
  seen: (number | null)[];
  score: number;
  /** Their score at each whole second of the run (index = second). */
  track: number[];
  falseCalls: number;
}

/** What a finished run leaves for the next player to beat. */
export function rivalFrom(run: Run, initials: string): Rival {
  return {
    initials,
    plan: run.plan,
    seen: run.hunters.map((h) => (h.state === 'spotted' ? h.delay : null)),
    score: run.score,
    track: [...run.track],
    falseCalls: run.falseCalls,
  };
}

/**
 * The duel's run: the rival's drones untouched, the rival's hunters at the same moments with the same travel times,
 * each from a new cloud bank (never the rival's bank for that hunter, never the bank of the hunter just before, and the
 * two hunters of a pair from different banks). `seed` picks the banks, so a duel replays from its seeds.
 */
export function duelSchedule(rival: Schedule, seed: number): Schedule {
  const rng = createRng(seed ^ 0x2545f491);
  const hunters: HunterPlan[] = [];
  let prev = -1;
  for (const h of rival.hunters) {
    // A pair: the second leaves within half a second of the first. It must avoid the first's bank, and so must the
    // hunter after the pair, which is what `prev` does.
    let b = rng.int(0, BANKS.length - 1);
    while (b === h.bank || b === prev) b = rng.int(0, BANKS.length - 1);
    hunters.push({ ...h, bank: b });
    prev = b;
  }
  return { seed, drones: rival.drones.map((d) => ({ ...d, hits: d.hits.map((x) => ({ ...x })) })), hunters };
}

/** The rival's score at run time t. */
export function rivalScoreAt(rival: Rival, t: number): number {
  const i = Math.max(0, Math.min(rival.track.length - 1, Math.floor(t)));
  return rival.track[i] ?? 0;
}

export type DuelWinner = 'you' | 'rival' | 'draw';

export interface DuelResult {
  rival: string;
  /** Hunters you saw sooner than the rival (including ones that got them). */
  sooner: number;
  /** Hunters the rival saw sooner than you. */
  later: number;
  you: number;
  them: number;
  winner: DuelWinner;
  /** Who forfeited by guessing at the map instead of looking (null: nobody did). */
  forfeit: 'you' | 'rival' | null;
}

/** Guessing, by the same rule the score card uses: at least GUESSING false calls, and more than half the hunters seen. */
export const guessing = (falseCalls: number, spotted: number): boolean => falseCalls >= GUESSING && falseCalls > spotted / 2;

/** Who saw hunter i first: 1 you, -1 the rival, 0 a tie (both missed, or the same moment). */
export function hunterEdge(you: number | null, them: number | null): 1 | -1 | 0 {
  if (you === null && them === null) return 0;
  if (them === null) return 1;
  if (you === null) return -1;
  return you < them - 1e-9 ? 1 : them < you - 1e-9 ? -1 : 0;
}

/**
 * The duel is won on score: both players had the same drones and the same hunter moments, so the score is a fair
 * comparison. Guessing can't win it: a player who guesses at the map (see `guessing`) forfeits to one who looked,
 * because a slow beat on SPACE, too slow to jam the map, could otherwise out-score an honest average player.
 */
export function duelResult(run: Run, rival: Rival): DuelResult {
  let sooner = 0, later = 0;
  run.hunters.forEach((h, i) => {
    if (h.state !== 'spotted' && h.state !== 'caught') return; // still to come: no edge yet (the board asks mid-run)
    const mine = h.state === 'spotted' ? h.delay : null;
    const edge = hunterEdge(mine, rival.seen[i] ?? null);
    if (edge > 0) sooner++;
    else if (edge < 0) later++;
  });
  const mineGuess = guessing(run.falseCalls, run.hunters.filter((h) => h.state === 'spotted').length);
  const theirGuess = guessing(rival.falseCalls, rival.seen.filter((x) => x !== null).length);
  const forfeit = mineGuess && !theirGuess ? 'you' : theirGuess && !mineGuess ? 'rival' : null;
  const winner: DuelWinner = forfeit === 'you' ? 'rival' : forfeit === 'rival' ? 'you'
    : run.score > rival.score ? 'you' : run.score < rival.score ? 'rival' : 'draw';
  return { rival: rival.initials, sooner, later, you: run.score, them: rival.score, winner, forfeit };
}

/** The one line the score card gets for a duel. */
export function duelLine(d: DuelResult): string {
  const eyes = `You saw ${d.sooner} ${d.sooner === 1 ? 'hunter' : 'hunters'} sooner than ${d.rival}, ${d.rival} saw ${d.later} sooner.`;
  const fmt = (n: number) => n.toLocaleString('en-US');
  if (d.forfeit === 'you') return `${eyes} Guessing isn't looking: ${d.rival} wins the duel.`;
  if (d.forfeit === 'rival') return `${eyes} ${d.rival} was guessing: you win the duel!`;
  if (d.winner === 'you') return `${eyes} You win the duel, ${fmt(d.you)} to ${fmt(d.them)}!`;
  if (d.winner === 'rival') return `${eyes} ${d.rival} wins the duel, ${fmt(d.them)} to ${fmt(d.you)}.`;
  return `${eyes} The duel is a draw at ${fmt(d.you)}.`;
}

/** How the rival did on one hunter, for the moment it resolves on your run: "KAY 0.9 s" or "KAY missed it". */
export function rivalOnHunter(rival: Rival, hunter: number): string {
  const s = rival.seen[hunter];
  return s === null || s === undefined ? `${rival.initials} missed it` : `${rival.initials} ${s.toFixed(1)} s`;
}
