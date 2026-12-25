import { describe, expect, it } from 'vitest';
import {
  LocalBoard, cleanInitials, eyesForDay, eyesPlaceFor, isSample, localDay, parseEntries, placeFor, prune, rank, toCsv,
  topAllTime, topForDay, type BoardStore, type Entry,
} from '../src/booth/leaderboard.ts';

function memory(limit = Infinity): BoardStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => {
      if (v.length > limit) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    remove: (k) => void data.delete(k),
  };
}

const DAY = '2026-12-16';
let n = 0;
const e = (score: number, over: Partial<Entry> = {}): Entry => ({
  id: `e${n++}`, initials: 'AAA', score, day: DAY, at: 1_000 + n, stats: { awareness: 50 }, ...over,
});

describe('ranking', () => {
  it('sorts by score, and a tie goes to whoever got there first', () => {
    const a = e(100, { at: 5 }), b = e(300, { at: 9 }), c = e(100, { at: 2 });
    expect(rank([a, b, c]).map((x) => x.id)).toEqual([b.id, c.id, a.id]);
  });

  it('keeps the daily board to today and the place a new score would take', () => {
    const list = [e(500), e(400), e(900, { day: '2026-12-15' }), e(300)];
    expect(topForDay(list, DAY).map((x) => x.score)).toEqual([500, 400, 300]);
    expect(topAllTime(list, 2).map((x) => x.score)).toEqual([900, 500]);
    expect(placeFor(list, DAY, 450)).toBe(2);
    expect(placeFor(list, DAY, 500)).toBe(2); // ties rank behind the earlier run
    expect(placeFor(list, DAY, 50)).toBe(4);
  });

  it('ranks sharpest eyes by awareness, then score', () => {
    const list = [e(100, { stats: { awareness: 80 } }), e(900, { stats: { awareness: 60 } }), e(300, { stats: { awareness: 80 } })];
    expect(eyesForDay(list, DAY).map((x) => x.score)).toEqual([300, 100, 900]);
    expect(eyesPlaceFor(list, DAY, 70)).toBe(3);
  });
});

describe('storage', () => {
  it('cleans initials to 1–3 letters or digits', () => {
    expect(cleanInitials('ab')).toBe('AB');
    expect(cleanInitials(' k!a@y# ')).toBe('KAY');
    expect(cleanInitials('abcdef')).toBe('ABC');
    expect(cleanInitials('')).toBe('???');
    expect(cleanInitials('!!')).toBe('???');
  });

  it('survives corrupt storage instead of crashing the booth', () => {
    expect(parseEntries(null)).toEqual([]);
    expect(parseEntries('{not json')).toEqual([]);
    expect(parseEntries('{"a":1}')).toEqual([]);
    const good = e(10);
    expect(parseEntries(JSON.stringify([good, { id: 1 }, null, { ...good, score: 'x' }, { ...good, score: null }]))).toEqual([good]);
  });

  it('adds, reads back and clears a day', () => {
    const store = memory();
    const board = new LocalBoard(store, 'k');
    const at = new Date(2026, 11, 16, 15, 0).getTime();
    const saved = board.add({ initials: 'kay', score: 1234, at, stats: { awareness: 77 } });
    board.add({ initials: 'Bo', score: 99, at: new Date(2026, 11, 15, 23, 59).getTime(), stats: { awareness: 10 } });
    expect(saved.initials).toBe('KAY');
    expect(saved.day).toBe('2026-12-16');
    expect(board.all()).toHaveLength(2);
    expect(board.clearDay('2026-12-16')).toBe(1);
    expect(board.all().map((x) => x.initials)).toEqual(['BO']);
    board.clearAll();
    expect(board.all()).toEqual([]);
  });

  it('uses local midnight for the daily reset', () => {
    expect(localDay(new Date(2026, 11, 16, 23, 59, 59).getTime())).toBe('2026-12-16');
    expect(localDay(new Date(2026, 11, 17, 0, 0, 1).getTime())).toBe('2026-12-17');
  });

  it('stays bounded over a long event but never drops a top score', () => {
    const old = e(99999, { day: '2026-11-01', at: 1 });
    const many = [old, ...Array.from({ length: 300 }, (_, i) => e(i, { at: 10 + i }))];
    const kept = prune(many, 120, DAY);
    expect(kept.length).toBeLessThanOrEqual(120);
    expect(kept.some((x) => x.id === old.id)).toBe(true); // all-time best kept
    expect(kept.some((x) => x.score === 299)).toBe(true); // today's best kept
  });

  it('falls back to a smaller board when storage is full', () => {
    const store = memory(60_000);
    const board = new LocalBoard(store, 'k');
    for (let i = 0; i < 700; i++) board.add({ initials: 'A', score: i, at: Date.now() + i, stats: { awareness: i % 100 } });
    const all = board.all();
    expect(all.length).toBeGreaterThan(0);
    expect(all.length).toBeLessThan(700);
    expect(Math.max(...all.map((x) => x.score))).toBe(699);
  });

  it('exports CSV with a column per stat', () => {
    const csv = toCsv([e(5, { initials: 'ZED', stats: { awareness: 40, cs: 70 } })]);
    const [head, row] = csv.trim().split('\n');
    expect(head).toBe('day,time,initials,score,awareness,cs');
    expect(row).toMatch(/^2026-12-16,.*,ZED,5,40,70$/);
  });
});

describe('sample scores', () => {
  it('tells made-up entries from real ones by id, and a real run never gets a sample id', () => {
    const board = new LocalBoard(memory());
    const real = board.add({ initials: 'KAY', score: 100, at: Date.now(), stats: {} });
    expect(isSample(real)).toBe(false);
    expect(isSample({ ...real, id: 'seed0' })).toBe(true);
    expect(isSample({ ...real, id: 'seedling' })).toBe(false);
  });
});
