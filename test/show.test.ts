import { describe, expect, it } from 'vitest';
import { beatsBy } from '../src/audio/beat.ts';
import { SKILLS, playBot, playSpammer } from '../src/core/bot.ts';
import { OVERTIME_AT, RUN_SECONDS } from '../src/core/config.ts';
import { summarize, type Result } from '../src/core/stats.ts';
import { nabSays } from '../src/render/screens.ts';
import { lightAt } from '../src/render/world.ts';

describe('the last thirty seconds', () => {
  it('stays day until the end is near, then turns to dusk and storm without going back', () => {
    expect(lightAt(0)).toEqual({ dusk: 0, storm: 0 });
    expect(lightAt(OVERTIME_AT - 5)).toEqual({ dusk: 0, storm: 0 });
    expect(lightAt(RUN_SECONDS)).toEqual({ dusk: 1, storm: 1 });
    for (let t = 0; t < RUN_SECONDS; t += 0.5) {
      expect(lightAt(t + 0.5).dusk).toBeGreaterThanOrEqual(lightAt(t).dusk);
      expect(lightAt(t + 0.5).storm).toBeGreaterThanOrEqual(lightAt(t).storm);
    }
  });

  it('has no beat before the storm, starts on it, and speeds up', () => {
    expect(beatsBy(OVERTIME_AT - 0.01)).toBe(0);
    expect(beatsBy(OVERTIME_AT)).toBe(1);
    const inTen = (from: number) => beatsBy(from + 10) - beatsBy(from);
    expect([inTen(60), inTen(70), inTen(80)]).toEqual([20, 25, 30]);
    expect(beatsBy(RUN_SECONDS + 60)).toBe(beatsBy(RUN_SECONDS));
  });
});

describe('what Nab says on the score card', () => {
  const r = (over: Partial<Result>): Result => ({ ...summarize(playBot(SKILLS.average, 3)), falseCalls: 0, hunters: 17, ...over });

  it('is startled by sharp eyes and smug about closed ones', () => {
    expect(nabSays(r({ spotted: 17, caught: 0 })).mood).toBe('startled');
    expect(nabSays(r({ spotted: 13, caught: 4 })).mood).toBe('startled');
    expect(nabSays(r({ spotted: 6, caught: 11 }))).toEqual({ mood: 'smug', lines: ['I got you 11 times.', 'Same time later?'] });
    expect(nabSays(r({ spotted: 0, caught: 17 })).lines[0]).toBe('You never saw me.');
  });

  it('is never impressed by guessing', () => {
    for (const kind of ['space', 'click', 'rhythm'] as const) {
      const s = summarize(playSpammer(kind, SKILLS.sharp, 5));
      expect(nabSays(s).mood).toBe('smug');
    }
  });
});
