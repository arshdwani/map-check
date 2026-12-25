// Beat the player before you: the duel replays the rival's run with the hunters moved to other cloud banks.
import { describe, expect, it } from 'vitest';
import { SKILLS, playBot, playSpammer } from '../src/core/bot.ts';
import { OVERTIME_AT } from '../src/core/config.ts';
import { duelLine, duelResult, duelSchedule, rivalFrom, rivalOnHunter, rivalScoreAt, type Rival } from '../src/core/duel.ts';
import { buildSchedule } from '../src/core/schedule.ts';
import { callKey, dronePos, drain, newRun, pointer, step, type Run } from '../src/core/sim.ts';
import { summarize } from '../src/core/stats.ts';
import { RIVAL_STALE, RivalDesk, mayChallenge, rivalName } from '../src/booth/rival.ts';
import { LocalBoard, toCsv, type BoardStore } from '../src/booth/leaderboard.ts';

const rivalOn = (seed: number, initials = 'KAY'): Rival => rivalFrom(playBot(SKILLS.average, seed), initials);

describe('the duel run', () => {
  it('keeps every hunter moment and travel time, but sends each hunter from another bank, for 200 seeds', () => {
    for (let s = 1; s <= 200; s++) {
      const theirs = buildSchedule(s);
      const mine = duelSchedule(theirs, s * 7919 + 3);
      expect(mine.hunters.length).toBe(theirs.hunters.length);
      mine.hunters.forEach((h, i) => {
        const r = theirs.hunters[i];
        expect(h.id).toBe(r.id);
        expect(h.spawnT).toBe(r.spawnT);
        expect(h.travel).toBe(r.travel);
        expect(h.bank).not.toBe(r.bank);
        if (i > 0) expect(h.bank).not.toBe(mine.hunters[i - 1].bank); // never twice in a row, pairs included
      });
      // The drones are the same in number and timing (the very same drones), and the storm is just as hard.
      expect(mine.drones).toEqual(theirs.drones);
      const late = (sc: typeof mine) => sc.hunters.filter((h) => h.spawnT >= OVERTIME_AT).map((h) => [h.spawnT, h.travel]);
      expect(late(mine)).toEqual(late(theirs));
    }
  });

  it('gives a different set of banks to a different challenger, so no two duels look alike', () => {
    const base = buildSchedule(42);
    const a = duelSchedule(base, 1).hunters.map((h) => h.bank), b = duelSchedule(base, 2).hunters.map((h) => h.bank);
    expect(a).not.toEqual(b);
  });

  it('replays identically from its seeds and inputs', () => {
    const play = () => {
      const rival = rivalOn(11); // the rival's own run comes from its seed and the bot's inputs
      const run = newRun(22, duelSchedule(rival.plan, 22));
      const log: string[] = [];
      while (!run.over) {
        for (const d of run.drones) {
          if (d.state === 'ripe' && d.id % 2 === 0 && run.t - d.ripeT > 0.25) {
            const p = dronePos(d, run.t);
            pointer(run, p.x, p.y);
          }
        }
        for (const h of run.hunters) if (h.state === 'active' && run.t - h.spawnT > h.travel * 0.5) callKey(run);
        step(run);
        log.push(...drain(run).map((e) => `${e.type}@${e.t.toFixed(3)}`));
      }
      return { log, result: duelResult(run, rival), track: run.track, summary: summarize(run) };
    };
    const a = play(), b = play();
    expect(a.log.length).toBeGreaterThan(100);
    expect(b).toEqual(a);
  });

  it('records the score each second, so the next player can race it', () => {
    const run = playBot(SKILLS.average, 5);
    expect(run.track.length).toBe(91);
    expect(run.track[0]).toBe(0);
    expect(run.track[90]).toBe(run.score);
    const rival = rivalFrom(run, 'KAY');
    expect(rivalScoreAt(rival, 45.7)).toBe(run.track[45]);
    expect(rivalScoreAt(rival, 999)).toBe(run.score);
  });
});

describe('who wins the duel', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 7919);

  it.each(['space', 'click'] as const)('a player who taps %s nonstop loses to an honest average bot', (kind) => {
    for (const s of seeds) {
      const rival = rivalOn(s, 'AVG');
      for (const hands of [SKILLS.average, SKILLS.sharp]) {
        const spam = playSpammer(kind, hands, s + 1, duelSchedule(rival.plan, s + 1));
        expect(duelResult(spam, rival).winner).toBe('rival');
      }
    }
  });

  it('tapping SPACE on a slow beat, too slow to jam the map, does not win either, even when it out-scores', () => {
    for (const s of seeds) {
      const rival = rivalOn(s, 'AVG');
      for (const hands of [SKILLS.average, SKILLS.sharp]) {
        const d = duelResult(playSpammer('rhythm', hands, s + 1, duelSchedule(rival.plan, s + 1)), rival);
        expect(d.winner).toBe('rival');
        expect(duelLine(d)).toContain("Guessing isn't looking");
      }
    }
  });

  it('never calls an honest player a guesser', () => {
    for (const s of seeds) {
      const rival = rivalOn(s, 'AVG');
      for (const skill of [SKILLS.beginner, SKILLS.average, SKILLS.sharp, SKILLS.headDown]) {
        expect(duelResult(playBot(skill, s + 2, duelSchedule(rival.plan, s + 2)), rival).forfeit).toBeNull();
      }
    }
  });

  it('goes to sharper eyes: the pro bot beats the average player on the same run', () => {
    for (const s of seeds.slice(0, 6)) {
      const rival = rivalOn(s, 'AVG');
      const pro = playBot(SKILLS.sharp, s + 1, duelSchedule(rival.plan, s + 1));
      const d = duelResult(pro, rival);
      expect(d.winner).toBe('you');
      expect(d.sooner).toBeGreaterThan(d.later);
    }
  });

  it('says it in one line, and names the rival on each hunter', () => {
    const rival = rivalOn(3);
    const me = playBot(SKILLS.sharp, 4, duelSchedule(rival.plan, 4));
    const d = duelResult(me, rival);
    expect(d.sooner + d.later).toBeLessThanOrEqual(me.hunters.length);
    expect(duelLine(d)).toMatch(/^You saw \d+ hunters? sooner than KAY, KAY saw \d+ sooner\. (You win the duel|KAY wins the duel|The duel is a draw)/);
    expect(d.forfeit).toBeNull();
    rival.seen.forEach((s, i) => expect(rivalOnHunter(rival, i)).toBe(s === null ? 'KAY missed it' : `KAY ${s.toFixed(1)} s`));
  });

  it('counts only hunters that have resolved while the run is still going', () => {
    const rival = rivalOn(8);
    const run: Run = newRun(9, duelSchedule(rival.plan, 9));
    expect(duelResult(run, rival)).toMatchObject({ sooner: 0, later: 0 });
  });
});

describe('the booth picks the rival', () => {
  it('has no opponent after an idle reset', () => {
    const desk = new RivalDesk();
    expect(desk.offer(rivalOn(1, 'KAY'), false, 100)).toBe(true);
    desk.idleReset();
    expect(desk.take(101)).toBeNull();
  });

  it('gives the rival to the next run only, and forgets it when the booth sits empty', () => {
    const desk = new RivalDesk();
    desk.offer(rivalOn(1, 'KAY'), false, 0);
    expect(desk.take(30)?.initials).toBe('KAY');
    expect(desk.take(60)).toBeNull(); // the run after that plays normally
    desk.offer(rivalOn(1, 'ZED'), false, 0);
    expect(desk.peek(RIVAL_STALE - 1)?.initials).toBe('ZED');
    expect(desk.take(RIVAL_STALE + 1)).toBeNull();
  });

  it('keeps the duel going when a player leaves no initials: they are known by their place today', () => {
    const desk = new RivalDesk();
    expect(rivalName('KAY', 14)).toBe('KAY');
    expect(rivalName('???', 14)).toBe('#14');
    expect(desk.offer(rivalOn(1, rivalName('???', 14)), false, 0)).toBe(true);
    expect(desk.take(1)?.initials).toBe('#14');
    expect(mayChallenge('#0', false)).toBe(false);
    expect(mayChallenge('#14', true)).toBe(false);
  });

  it('never makes a bot, an unnamed "???" or a sample score the opponent', () => {
    const desk = new RivalDesk();
    expect(desk.offer(rivalOn(1, 'KAY'), true, 0)).toBe(false); // the attract, soak or film bot played it
    expect(desk.offer(rivalOn(1, '???'), false, 0)).toBe(false);
    expect(desk.offer(rivalOn(1, 'BOT'), false, 0)).toBe(false);
    expect(desk.take(1)).toBeNull();
    expect(mayChallenge('KAY', false)).toBe(true);
    expect(mayChallenge('', false)).toBe(false);
    // Sample scores are board entries made by the recording scripts, not runs: they never reach the desk at all.
  });

  it('still loads a leaderboard saved before duels existed, and keeps adding to it', () => {
    const data = new Map<string, string>();
    const store: BoardStore = { get: (k) => data.get(k) ?? null, set: (k, v) => void data.set(k, v), remove: (k) => void data.delete(k) };
    // Exactly what the booth wrote before this change.
    data.set('mapcheck.board.v1', JSON.stringify([
      { id: 'm1abc-x1y2z3', initials: 'KAY', score: 2840, day: '2026-12-24', at: 1798000000000, stats: { awareness: 61, cs: 82, spotted: 14, hunters: 17, avgSpotMs: 1900, falseCalls: 0 } },
      { id: 'seed0', initials: 'ACE', score: 4100, day: '2026-12-24', at: 1798000100000, stats: { awareness: 80, cs: 90, spotted: 16, hunters: 17, avgSpotMs: 1100, falseCalls: 1 } },
    ]));
    const board = new LocalBoard(store);
    expect(board.all().map((e) => e.initials)).toEqual(['KAY', 'ACE']);
    board.add({ initials: 'ZED', score: 3000, at: 1798000200000, stats: { awareness: 70, cs: 85, spotted: 15, hunters: 17, avgSpotMs: 1500, falseCalls: 0, duel: 1 } });
    const all = board.all();
    expect(all).toHaveLength(3);
    expect(all[2].stats.duel).toBe(1);
    expect(toCsv(all).split('\n')[0]).toContain('duel');
  });
});
