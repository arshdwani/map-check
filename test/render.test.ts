import { describe, expect, it } from 'vitest';
import { MAP } from '../src/core/config.ts';
import { wrapLines } from '../src/render/paint.ts';
import { AGAIN, CARD_GUARD, KEYS, initialsKeys } from '../src/render/screens.ts';

describe('wrapped text', () => {
  const measure = (s: string) => s.length * 10; // every letter 10 px wide

  it('never lets a line pass the width, and keeps every word in order', () => {
    const s = 'Be the first on the board! The pro bot scores about 3,800.';
    for (const max of [120, 200, 430, 1000]) {
      const lines = wrapLines(measure, s, max);
      expect(lines.join(' ')).toBe(s);
      for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(max);
    }
  });

  it('keeps a word longer than the width on its own line', () => {
    expect(wrapLines(measure, 'a verylongword b', 50)).toEqual(['a', 'verylongword', 'b']);
    expect(wrapLines(measure, '', 50)).toEqual([]);
  });
});

describe('the score card keeps its player', () => {
  it('keeps the initials keys off the map too, and never overlapping', () => {
    const keys = initialsKeys();
    expect(keys.map((k) => k.id).sort()).toEqual([...KEYS.map((k) => `key:${k}`), 'del', 'ok'].sort());
    for (const k of keys) expect(k.x + k.w).toBeLessThan(MAP.x);
    keys.forEach((a, i) => keys.slice(i + 1).forEach((b) => {
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }));
  });

  it('holds PLAY AGAIN well clear of the map, where the last clicks of a run land', () => {
    expect(AGAIN.x + AGAIN.w).toBeLessThan(MAP.x - 200);
    expect(CARD_GUARD).toBeGreaterThanOrEqual(1.2);
  });
});
