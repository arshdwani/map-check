// Who the next player duels: the person who just finished a run, by their initials, or by their place today ("#14")
// when they left none (on a busy day most runs miss the board, and the duel must not stop there). Bots (attract demo,
// soak, film), runs still called "???" and sample scores never become the rival. The rival waits for exactly one run:
// the next run takes it. The idle watchdog (a run abandoned mid-play), the operator's Esc and a long empty booth
// clear it, because by then the player before you has walked away. Time is passed in, so the tests drive it.

import type { Rival } from '../core/duel.ts';

/** s of empty booth (attract only, nobody starting) after which the last player no longer counts as "before you". */
export const RIVAL_STALE = 600;

const REAL = /^([A-Z0-9]{1,3}|#[1-9]\d*)$/;

/** What the next player calls this one: their initials, or their place today if they left none. */
export const rivalName = (initials: string, place: number): string => (initials === '???' ? `#${place}` : initials);

/** May a finished run become the next player's rival? */
export function mayChallenge(initials: string, byBot: boolean): boolean {
  return !byBot && REAL.test(initials) && initials !== 'BOT';
}

export class RivalDesk {
  private waiting: Rival | null = null;
  private since = 0;

  /** A run was saved: it is the one to beat (if a person played it). */
  offer(rival: Rival, byBot: boolean, now: number): boolean {
    if (!mayChallenge(rival.initials, byBot)) return false;
    this.waiting = rival;
    this.since = now;
    return true;
  }

  /** The rival for a run starting now, if any. The next run after this one plays normally unless a new one is offered. */
  take(now: number): Rival | null {
    const r = this.peek(now);
    this.waiting = null;
    return r;
  }

  peek(now: number): Rival | null {
    if (this.waiting && now - this.since > RIVAL_STALE) this.waiting = null;
    return this.waiting;
  }

  /** The idle watchdog or the operator reset the booth: no opponent for whoever comes next. */
  idleReset(): void {
    this.waiting = null;
  }
}
