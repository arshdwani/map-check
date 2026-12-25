import { describe, expect, it } from 'vitest';
import { FALSE_CALL_EYES, PRO_PAR } from '../src/core/config.ts';
import { SKILLS, playBot, playSpammer } from '../src/core/bot.ts';
import { callKey, dronePos, newRun, pointer, step } from '../src/core/sim.ts';
import { clock, summarize, titleFor, versusPro } from '../src/core/stats.ts';
import { createRng, hashSeed } from '../src/core/rng.ts';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('rng', () => {
  it('is deterministic and stays in range', () => {
    const a = createRng(5), b = createRng(5);
    for (let i = 0; i < 1000; i++) {
      const x = a.next();
      expect(x).toBe(b.next());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    const r = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const n = r.int(2, 4);
      expect(n === 2 || n === 3 || n === 4).toBe(true);
    }
    expect(hashSeed('2026-12-16')).toBe(hashSeed('2026-12-16'));
    expect(hashSeed('2026-12-16')).not.toBe(hashSeed('2026-12-17'));
  });
});

describe('balance (the game rewards looking at the map)', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => (i + 1) * 7919);
  const results = Object.fromEntries(
    Object.entries(SKILLS).map(([k, s]) => [k, seeds.map((seed) => summarize(playBot(s, seed)))]),
  );

  it('a player who never looks at the map scores far below one who glances every few seconds', () => {
    const headDown = mean(results.headDown.map((r) => r.score));
    const average = mean(results.average.map((r) => r.score));
    const sharp = mean(results.sharp.map((r) => r.score));
    expect(headDown).toBeLessThan(average * 0.25);
    expect(average).toBeLessThan(sharp);
    expect(mean(results.headDown.map((r) => r.awareness))).toBe(0);
  });

  it('looking costs last hits: a head-down player farms no worse per drone on a clear map', () => {
    const avg = results.average.filter((r) => r.csWhileHunted !== null && r.csWhileClear !== null);
    expect(mean(avg.map((r) => r.csWhileClear!))).toBeGreaterThan(mean(avg.map((r) => r.csWhileHunted!)));
  });

  it('ranks skill: sharper eyes give higher awareness and a better title', () => {
    expect(mean(results.sharp.map((r) => r.awareness))).toBeGreaterThan(mean(results.average.map((r) => r.awareness)));
    expect(results.headDown[0].title).toBe('Head Down');
  });

  it('is hard to finish clean: the average player sees 12 to 14 hunters of 17, and even the pro bot rarely sees all', () => {
    const seen = (rs: { spotted: number }[]) => mean(rs.map((r) => r.spotted));
    expect(seen(results.average)).toBeGreaterThanOrEqual(12);
    expect(seen(results.average)).toBeLessThanOrEqual(14);
    expect(results.average.filter((r) => r.spotted === 17).length).toBeLessThanOrEqual(1);
    expect(seen(results.sharp)).toBeLessThan(17);
  });

  it('still gives a beginner a decent card: points on the board and a title above the bottom one', () => {
    expect(results.beginner.filter((r) => r.score > 0).length).toBe(seeds.length);
    expect(mean(results.beginner.map((r) => r.score))).toBeGreaterThan(600);
    expect(results.beginner.filter((r) => r.title === 'Head Down').length).toBeLessThanOrEqual(3);
  });

  it('leaves room above the pro bot: a very good player who glances more often beats it and earns the top title', () => {
    const elite = { ...SKILLS.sharp, glanceEvery: 0.9, reaction: 0.2, cursorSpeed: 3800, earlyClick: 0.01 };
    const best = seeds.map((s) => summarize(playBot(elite, s)));
    expect(mean(best.map((r) => r.score))).toBeGreaterThan(mean(results.sharp.map((r) => r.score)));
    expect(best.some((r) => r.title === 'Cloud9 Eyes')).toBe(true);
  });

  it('quotes the pro bot\'s real score on the empty board', () => {
    expect(Math.abs(mean(results.sharp.map((r) => r.score)) - PRO_PAR)).toBeLessThan(150);
  });

  it('spam-clicking every drone loses to clicking on the glow', () => {
    const spam = seeds.map((seed) => {
      const run = newRun(seed);
      while (!run.over) {
        if (run.tick % 6 === 0) {
          for (const d of run.drones) {
            if (d.state === 'fighting' || d.state === 'ripe') {
              const p = dronePos(d, run.t);
              pointer(run, p.x, p.y);
            }
          }
        }
        step(run);
        run.events = [];
      }
      return summarize(run);
    });
    // Same eyes (neither looks at the map), different hands.
    expect(mean(spam.map((r) => r.lastHits))).toBeLessThan(mean(results.headDown.map((r) => r.lastHits)));
    expect(mean(spam.map((r) => r.whiffs))).toBeGreaterThan(20);
  });
});

describe('balance (looking beats guessing)', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => (i + 1) * 7919);
  const honest = seeds.map((s) => summarize(playBot(SKILLS.average, s)));
  const RANKS = ['Head Down', 'Lane Locked', 'Glancer', 'Map Reader', 'Shotcaller', 'Cloud9 Eyes'];
  const title = (rs: { title: string }[]) => mean(rs.map((r) => RANKS.indexOf(r.title)));

  // Even with the pro bot's hands, hammering the map loses to the average honest player on every count.
  it.each(['space', 'click'] as const)('a player who spams %s at the map loses on score, title and eyes', (kind) => {
    for (const hands of [SKILLS.average, SKILLS.sharp]) {
      const spam = seeds.map((s) => summarize(playSpammer(kind, hands, s)));
      expect(mean(spam.map((r) => r.score))).toBeLessThan(mean(honest.map((r) => r.score)) * 0.5);
      expect(title(spam)).toBeLessThan(title(honest));
      expect(Math.max(...spam.map((r) => r.awareness))).toBeLessThan(Math.min(...honest.map((r) => r.awareness)));
      for (const r of spam) expect(RANKS.indexOf(r.title)).toBeLessThanOrEqual(1);
    }
  });

  it('tapping SPACE on a slow beat, too slow to jam the map, still loses to the same hands with honest eyes', () => {
    const beat = seeds.map((s) => summarize(playSpammer('rhythm', SKILLS.average, s)));
    expect(mean(beat.map((r) => r.score))).toBeLessThan(mean(honest.map((r) => r.score)));
    expect(title(beat)).toBeLessThan(title(honest));
    expect(mean(beat.map((r) => r.awareness))).toBeLessThan(mean(honest.map((r) => r.awareness)) * 0.6);
  });

  it('three honest slips cost little', () => {
    const slips = seeds.map((s) => {
      const run = playBot(SKILLS.average, s); // the run is over: add the slips to the finished tally
      run.falseCalls = 3;
      return summarize(run);
    });
    slips.forEach((r, i) => expect(honest[i].awareness - r.awareness).toBeLessThanOrEqual(3 * FALSE_CALL_EYES + 1));
    expect(title(honest) - title(slips)).toBeLessThan(0.5);
  });

  it('the card tells a guesser so, and never says they matched the pro bot', () => {
    const pro = summarize(playBot(SKILLS.sharp, 909));
    const beat = summarize(playSpammer('rhythm', SKILLS.sharp, 909));
    expect(beat.falseCalls).toBeGreaterThan(10);
    expect(versusPro(beat, pro)).toMatch(/with no hunter there/);
    expect(beat.lines.join(' ')).toMatch(/calls with no hunter there/);
    const run = newRun(909);
    while (!run.over) { callKey(run); step(run); run.events = []; }
    expect(summarize(run).lines.join(' ')).toMatch(/mashed the map until it jammed/);
  });
});

describe('the pro bot', () => {
  it('replays the same seed identically, so its run can sit on the player\'s card', () => {
    const a = summarize(playBot(SKILLS.sharp, 31337));
    const b = summarize(playBot(SKILLS.sharp, 31337));
    expect(a).toEqual(b);
    // Same schedule as any run on that seed: same hunters at the same times.
    const you = summarize(playBot(SKILLS.headDown, 31337));
    expect(you.timeline.hunters.map((h) => h.spawnT)).toEqual(a.timeline.hunters.map((h) => h.spawnT));
  });

  it('names the gap in hunters seen, then in speed, then says when you matched it', () => {
    const pro = summarize(playBot(SKILLS.sharp, 5150));
    const missed = summarize(playBot(SKILLS.headDown, 5150));
    expect(versusPro(missed, pro)).toMatch(new RegExp(`the pro bot saw ${pro.spotted} of ${pro.hunters} hunters.*You saw 0\\.$`));
    const slow = { ...pro, avgSpot: pro.avgSpot + 1.2 };
    expect(versusPro(slow, pro)).toMatch(/1\.2 s sooner than you\.$/);
    expect(versusPro(pro, pro)).toMatch(/^You matched the pro bot/);
  });
});

describe('the score card', () => {
  it('summarises a run into the numbers on the card and the board', () => {
    const r = summarize(playBot(SKILLS.demo, 4242));
    expect(r.hunters).toBe(r.spotted + r.caught);
    expect(r.ripeTotal).toBe(r.lastHits + r.timeline.missed.length);
    expect(r.csPct).toBe(Math.round((100 * r.lastHits) / r.ripeTotal));
    expect(r.awareness).toBeGreaterThan(0);
    expect(r.awareness).toBeLessThanOrEqual(100);
    expect(r.timeline.hunters).toHaveLength(r.hunters);
    expect(r.lines.length).toBeGreaterThanOrEqual(2);
    expect(r.lines.length).toBeLessThanOrEqual(3);
    expect(r.lines[0]).toMatch(/^You saw \d+ of \d+ hunters/);
  });

  it('names the moment the player was caught', () => {
    const run = playBot(SKILLS.headDown, 77);
    const r = summarize(run);
    expect(r.caught).toBe(r.hunters);
    expect(r.lines[0]).toMatch(/none of the \d+ hunters/);
    // Never looking scores 0: the card explains the 0 instead of naming one moment.
    expect(r.lines[1]).toMatch(r.score === 0 ? /that is why the score is 0/ : /^At \d:\d\d a hunter got you/);
  });

  it('gives titles from map awareness and last hits', () => {
    expect(titleFor(100, 100)).toBe('Cloud9 Eyes');
    expect(titleFor(80, 75)).toBe('Shotcaller');
    expect(titleFor(0, 60)).toBe('Head Down');
    expect(titleFor(40, 80)).toBe('Glancer');
  });

  it('formats the clock', () => {
    expect([0, 9.9, 59, 60, 90].map(clock)).toEqual(['0:00', '0:09', '0:59', '1:00', '1:30']);
  });
});

describe('booth reliability', () => {
  it('starts every run from a clean slate: 300 runs in one process match fresh runs', () => {
    const fresh = (seed: number) => summarize(playBot(SKILLS.average, seed));
    const reference = [3, 17, 256].map(fresh);
    for (let i = 0; i < 300; i++) playBot(SKILLS.demo, 1000 + i);
    expect([3, 17, 256].map(fresh)).toEqual(reference);
  });
});

// ---- Edge cases: summarize and versusPro --------------------------------------------------------------------------

describe('a run where no hunter was resolved', () => {
  const noHunters = () => {
    const run = playBot(SKILLS.sharp, 2024);
    run.hunters = [];
    return run;
  };
  const stillFlying = () => {
    const run = playBot(SKILLS.sharp, 2024);
    for (const h of run.hunters) h.state = 'active';
    return run;
  };

  it('summarises to zero hunters with no NaN anywhere', () => {
    for (const run of [noHunters(), stillFlying()]) {
      const r = summarize(run);
      expect(r).toMatchObject({ hunters: 0, spotted: 0, caught: 0, avgSpot: 0, awareness: 0, csWhileHunted: null });
      expect(r.timeline.hunters).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
      expect(r.lines.every((l) => !/NaN|undefined/.test(l))).toBe(true);
      expect(r.title).toBe(titleFor(0, r.csPct));
    }
  });

  it('still opens with a line about the hunters, so the pro-bot line can replace it', () => {
    // The booth replaces lines[0] (the eyes line) with versusPro(...); a last-hit line must not sit there.
    const r = summarize(noHunters());
    expect(r.lines[0]).toMatch(/hunter/i);
    expect(r.lines[0]).not.toMatch(/^Last hits/);
    if (r.csWhileClear !== null) expect(r.lines.some((l) => /^Last hits/.test(l))).toBe(false); // needs both halves
  });

  it('gives versusPro a sensible line instead of "matched 0/0"', () => {
    const r = summarize(noHunters());
    const line = versusPro(r, r);
    expect(line).not.toMatch(/matched/);
    expect(line).not.toMatch(/0\/0/);
    expect(line).toMatch(/hunter/i);
  });

  it('never compares speed against a pro that saw no hunter', () => {
    const pro = summarize(playBot(SKILLS.headDown, 5150)); // saw nothing: avgSpot 0 means "none", not "instant"
    const you = summarize(playBot(SKILLS.sharp, 5150));
    expect(pro.spotted).toBe(0);
    expect(you.spotted).toBeGreaterThan(0);
    const line = versusPro(you, pro);
    expect(line).not.toMatch(/sooner than you/);
    expect(line).not.toMatch(/its 0\.0 s/);
  });

  it('does not say you matched the pro when neither of you saw a hunter', () => {
    const r = summarize(playBot(SKILLS.headDown, 77));
    expect(r.hunters).toBeGreaterThan(0);
    expect(versusPro(r, r)).not.toMatch(/matched/);
  });
});

describe('a player who matches the pro bot exactly', () => {
  const pro = summarize(playBot(SKILLS.sharp, 909));

  it('gets the matched line with identical numbers', () => {
    const you = summarize(playBot(SKILLS.sharp, 909));
    expect(you).toEqual(pro);
    expect(pro.spotted).toBeGreaterThan(0);
    expect(versusPro(you, pro)).toBe(
      `You matched the pro bot on this exact run: ${pro.spotted}/${pro.hunters} seen, ${pro.avgSpot.toFixed(1)} s vs its ${pro.avgSpot.toFixed(1)} s.`,
    );
  });

  it('allows 0.3 s of slack, then names the gap', () => {
    expect(versusPro({ ...pro, avgSpot: pro.avgSpot + 0.25 }, pro)).toMatch(/^You matched/);
    expect(versusPro({ ...pro, avgSpot: pro.avgSpot + 0.5 }, pro)).toMatch(/0\.5 s sooner than you\.$/);
    expect(versusPro({ ...pro, spotted: pro.spotted - 1 }, pro)).toMatch(new RegExp(`You saw ${pro.spotted - 1}\\.$`));
  });
});

describe('score card for a first-timer who never looks', () => {
  const idle = () => { const run = newRun(4242); while (!run.over) { step(run); run.events = []; } return summarize(run); };
  it('explains a 0 and never praises split attention', () => {
    const r = idle();
    expect(r.score).toBe(0);
    expect(r.lines.join(' ')).not.toMatch(/held up/);
    expect(r.lines.slice(1, 3).join(' ')).toMatch(/that is why the score is 0/);
    expect(r.lines.slice(1, 3).join(' ')).toMatch(/No last hits landed/);
  });
  it('never calls it split attention when the player never looked', () => {
    for (const seed of [77, 101, 202, 303]) {
      const r = summarize(playBot(SKILLS.headDown, seed));
      expect(r.lines.join(' ')).not.toMatch(/split attention|cost of looking/);
    }
  });
  it('keeps the split-attention line for a player who lands last hits', () => {
    const r = summarize(playBot(SKILLS.sharp, 31337));
    expect(r.lines.join(' ')).not.toMatch(/No last hits landed|that is why the score is 0/);
  });
});
